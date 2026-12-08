FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg libsndfile1 git curl build-essential \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install CPU PyTorch, FastAPI, Coqui TTS, and pin compatible transformers/numpy versions
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir torch torchaudio --index-url https://download.pytorch.org/whl/cpu && \
    pip install --no-cache-dir fastapi "uvicorn[standard]" python-multipart TTS && \
    pip install --no-cache-dir "transformers==4.39.3" "numpy<2.0"

ENV COQUI_TOS_AGREED=1 \
    TORCH_FORCE_NO_WEIGHTS_ONLY_LOAD=1 \
    PYTHONUNBUFFERED=1

# Pre-download & verify XTTS-v2 at build time (catches import/weight errors before deploy)
RUN python -c 'from TTS.api import TTS; TTS("tts_models/multilingual/multi-dataset/xtts_v2", gpu=False); print("XTTS-v2 ready")'

COPY server.py /app/server.py

EXPOSE 8000
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
