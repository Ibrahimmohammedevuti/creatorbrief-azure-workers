FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    espeak-ng libsndfile1 git \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN pip install --no-cache-dir fastapi uvicorn "kokoro>=0.9.4" soundfile numpy

COPY server.py /app/server.py

# Pre-warm Kokoro-82M weights into image so cold starts take ~2-4s instead of downloading every boot
RUN python -c "from kokoro import KPipeline; p = KPipeline(lang_code='a'); list(p('CreatorBrief ready.', voice='am_adam', speed=1.0))"

EXPOSE 8000
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
