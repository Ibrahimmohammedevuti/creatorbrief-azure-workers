import os
import hmac
import subprocess
import tempfile
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

app = FastAPI(title="CreatorBrief Piper TTS + FFmpeg Render Worker")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

AUTH_TOKEN = os.environ.get("OFFLOAD_AUTH_TOKEN", "").strip()

def check_auth(token: str | None):
    if AUTH_TOKEN and (not token or not hmac.compare_digest(token, AUTH_TOKEN)):
        raise HTTPException(status_code=401, detail="Invalid offload token")

class TtsRequest(BaseModel):
    text: str
    voice: str = "am_adam"
    speed: float = 1.0

@app.get("/health")
def health():
    return {"ok": True, "engine": "piper-tts+ffmpeg", "license": "MIT/LGPL"}

@app.post("/api/tts")
def piper_tts(req: TtsRequest, x_offload_token: str | None = Header(default=None)):
    check_auth(x_offload_token)
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required")

    female = req.voice in ("af_heart", "af_bella", "bf_emma")
    model_path = "/app/voices/en_US-amy-medium.onnx" if female else "/app/voices/en_US-ryan-medium.onnx"
    length_scale = 1.0 / max(0.75, min(1.5, float(req.speed or 1.0)))

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as out_f:
        out_path = out_f.name

    try:
        proc = subprocess.run(
            ["piper", "--model", model_path, "--length_scale", f"{length_scale:.2f}", "--output_file", out_path],
            input=text.encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=30,
        )
        if proc.returncode != 0:
            raise HTTPException(status_code=500, detail="Piper synthesis failed")
        with open(out_path, "rb") as f:
            wav_bytes = f.read()
        return Response(content=wav_bytes, media_type="audio/wav")
    finally:
        if os.path.exists(out_path):
            os.remove(out_path)

@app.post("/api/mux-mp4")
async def mux_mp4(
    video: UploadFile = File(...),
    audio: UploadFile = File(...),
    audio_volume: float = Form(1.0),
    x_offload_token: str | None = Header(default=None),
):
    check_auth(x_offload_token)
    with tempfile.TemporaryDirectory() as tmp:
        v_path = os.path.join(tmp, "video.mp4")
        a_path = os.path.join(tmp, "audio.wav")
        out_path = os.path.join(tmp, "final.mp4")

        with open(v_path, "wb") as f:
            f.write(await video.read())
        with open(a_path, "wb") as f:
            f.write(await audio.read())

        vol = max(0.0, min(2.0, float(audio_volume)))
        cmd = [
            "ffmpeg", "-y",
            "-i", v_path,
            "-i", a_path,
            "-filter:a", f"volume={vol:.2f}",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "128k",
            "-shortest", "-movflags", "+faststart",
            out_path,
        ]
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=90)
        if proc.returncode != 0:
            raise HTTPException(status_code=500, detail="FFmpeg mux failed")

        with open(out_path, "rb") as f:
            return Response(content=f.read(), media_type="video/mp4")
