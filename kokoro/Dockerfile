FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    espeak-ng libsndfile1 git \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu && \
    pip install --no-cache-dir fastapi uvicorn "kokoro>=0.9.4" soundfile numpy

COPY server.py /app/server.py

# Pre-warm American (a) and British (b) pipelines and bake all 10 voice packs into the image
RUN python -c "\
from kokoro import KPipeline; \
pa = KPipeline(lang_code='a'); \
pb = KPipeline(lang_code='b'); \
[list(pa('Ready.', voice=v, speed=1.0)) for v in ['af_heart','af_bella','af_nicole','af_sarah','af_sky','am_adam','am_michael']]; \
[list(pb('Ready.', voice=v, speed=1.0)) for v in ['bf_emma','bm_george','bm_lewis']]"

EXPOSE 8000
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
