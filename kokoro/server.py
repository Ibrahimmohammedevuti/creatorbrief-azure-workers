import io
import os
import hmac
import numpy as np
import soundfile as sf
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel
from kokoro import KPipeline

app = FastAPI(title="CreatorBrief Kokoro-82M Commercial TTS")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

AUTH_TOKEN = os.environ.get("OFFLOAD_AUTH_TOKEN", "").strip()
pipelines = {}

VOICE_LANG = {
    "af_heart": "a",
    "af_bella": "a",
    "af_nicole": "a",
    "af_sarah": "a",
    "af_sky": "a",
    "am_adam": "a",
    "am_michael": "a",
    "bf_emma": "b",
    "bm_george": "b",
    "bm_lewis": "b",
}

VOICE_ALIASES = {
    "heart": "af_heart",
    "bella": "af_bella",
    "nicole": "af_nicole",
    "sarah": "af_sarah",
    "sky": "af_sky",
    "adam": "am_adam",
    "michael": "am_michael",
    "emma": "bf_emma",
    "george": "bm_george",
    "lewis": "bm_lewis",
}

def get_pipeline(lang_code: str) -> KPipeline:
    if lang_code not in pipelines:
        pipelines[lang_code] = KPipeline(lang_code=lang_code)
    return pipelines[lang_code]

@app.on_event("startup")
def warmup_pipelines():
    get_pipeline("a")
    get_pipeline("b")

class TtsRequest(BaseModel):
    text: str
    voice: str = "am_adam"
    speed: float = 1.0

@app.get("/health")
def health():
    return {
        "ok": True,
        "engine": "kokoro-82m",
        "voices": sorted(VOICE_LANG.keys()),
        "license": "Apache-2.0",
    }

@app.post("/api/tts")
def synthesize(req: TtsRequest, x_offload_token: str | None = Header(default=None)):
    if AUTH_TOKEN and (not x_offload_token or not hmac.compare_digest(x_offload_token, AUTH_TOKEN)):
        raise HTTPException(status_code=401, detail="Invalid offload token")

    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required")

    raw_voice = (req.voice or "am_adam").strip().lower()
    voice = VOICE_ALIASES.get(raw_voice, raw_voice)
    if voice not in VOICE_LANG:
        voice = "am_adam"

    lang = VOICE_LANG[voice]
    speed = max(0.75, min(1.5, float(req.speed or 1.0)))

    pipe = get_pipeline(lang)
    chunks = [audio for _, _, audio in pipe(text, voice=voice, speed=speed)]
    if not chunks:
        raise HTTPException(status_code=500, detail="Empty audio output")

    combined = np.concatenate(chunks)
    buf = io.BytesIO()
    sf.write(buf, combined, 24000, format="WAV", subtype="PCM_16")
    return Response(content=buf.getvalue(), media_type="audio/wav")
