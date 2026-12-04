import os
import hmac
import tempfile
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

app = FastAPI(title="CreatorBrief XTTS-v2 Multilingual & Voice Clone Worker")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

AUTH_TOKEN = os.environ.get("OFFLOAD_AUTH_TOKEN", "").strip()
_tts_model = None

def check_auth(token: str | None):
    if AUTH_TOKEN and (not token or not hmac.compare_digest(token, AUTH_TOKEN)):
        raise HTTPException(status_code=401, detail="Invalid offload token")

def get_tts():
    global _tts_model
    if _tts_model is None:
        from TTS.api import TTS
        _tts_model = TTS("tts_models/multilingual/multi-dataset/xtts_v2", gpu=False)
    return _tts_model

@app.get("/health")
def health():
    return {"ok": True, "engine": "coqui-xtts-v2", "languages": 17}

@app.post("/api/clone-tts")
async def clone_tts(
    text: str = Form(...),
    language: str = Form("en"),
    speaker_wav: UploadFile = File(...),
    x_offload_token: str | None = Header(default=None),
):
    check_auth(x_offload_token)
    clean_text = (text or "").strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text is required")

    with tempfile.TemporaryDirectory() as tmp:
        ref_path = os.path.join(tmp, "reference.wav")
        out_path = os.path.join(tmp, "cloned.wav")
        with open(ref_path, "wb") as f:
            f.write(await speaker_wav.read())

        tts = get_tts()
        tts.tts_to_file(
            text=clean_text,
            speaker_wav=ref_path,
            language=(language or "en").strip(),
            file_path=out_path,
        )
        with open(out_path, "rb") as f:
            return Response(content=f.read(), media_type="audio/wav")
