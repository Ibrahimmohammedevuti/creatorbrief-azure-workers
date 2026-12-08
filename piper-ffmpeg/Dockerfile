FROM node:20-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg curl ca-certificates tar \
 && rm -rf /var/lib/apt/lists/*

# Install standalone Piper Linux x86_64 binary
WORKDIR /opt
RUN curl -fsSL "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz" \
    -o /tmp/piper.tar.gz \
 && tar -xzf /tmp/piper.tar.gz -C /opt \
 && rm -f /tmp/piper.tar.gz \
 && chmod +x /opt/piper/piper

# Bundle all 5 StudioVoice Express ONNX voices + JSON configs
RUN mkdir -p /app/voices && \
    BASE="https://huggingface.co/rhasspy/piper-voices/resolve/main/en" && \
    curl -fsSL "$BASE/en_US/ryan/medium/en_US-ryan-medium.onnx" -o /app/voices/en_US-ryan-medium.onnx && \
    curl -fsSL "$BASE/en_US/ryan/medium/en_US-ryan-medium.onnx.json" -o /app/voices/en_US-ryan-medium.onnx.json && \
    curl -fsSL "$BASE/en_US/amy/medium/en_US-amy-medium.onnx" -o /app/voices/en_US-amy-medium.onnx && \
    curl -fsSL "$BASE/en_US/amy/medium/en_US-amy-medium.onnx.json" -o /app/voices/en_US-amy-medium.onnx.json && \
    curl -fsSL "$BASE/en_US/lessac/medium/en_US-lessac-medium.onnx" -o /app/voices/en_US-lessac-medium.onnx && \
    curl -fsSL "$BASE/en_US/lessac/medium/en_US-lessac-medium.onnx.json" -o /app/voices/en_US-lessac-medium.onnx.json && \
    curl -fsSL "$BASE/en_GB/alba/medium/en_GB-alba-medium.onnx" -o /app/voices/en_GB-alba-medium.onnx && \
    curl -fsSL "$BASE/en_GB/alba/medium/en_GB-alba-medium.onnx.json" -o /app/voices/en_GB-alba-medium.onnx.json && \
    curl -fsSL "$BASE/en_GB/northern_english_male/medium/en_GB-northern_english_male-medium.onnx" -o /app/voices/en_GB-northern_english_male-medium.onnx && \
    curl -fsSL "$BASE/en_GB/northern_english_male/medium/en_GB-northern_english_male-medium.onnx.json" -o /app/voices/en_GB-northern_english_male-medium.onnx.json

WORKDIR /app
RUN npm init -y && npm install express cors multer
COPY server.js /app/server.js

ENV NODE_ENV=production \
    PIPER_BIN=/opt/piper/piper \
    VOICES_DIR=/app/voices

EXPOSE 8000
CMD ["node", "server.js"]
