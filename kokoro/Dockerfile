FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    espeak-ng libsndfile1 git \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu && \
    pip install --no-cache-dir fastapi uvicorn "kokoro>=0.9.4" soundfile numpy

COPY server.py /app/server.py

# Pre-warm American (a) and British (b) pipelines so first requests do not stall
RUN python -c "from kokoro import KPipeline; [list(KPipeline(lang_code=c)('Ready.', voice=v, speed=1.0)) for c, v in [('a', 'am_adam'), ('b', 'bf_emma')]]"

EXPOSE 8000
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
