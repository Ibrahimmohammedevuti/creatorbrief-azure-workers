FROM node:20-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium ffmpeg ca-certificates fonts-liberation \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
    libxcomposite1 libxdamage1 libxrandr2 libgbm1 libasound2 \
 && rm -rf /var/lib/apt/lists/*

ENV REMOTION_CHROME_EXECUTABLE=/usr/bin/chromium

WORKDIR /app
RUN npm init -y && npm install express cors remotion @remotion/bundler @remotion/renderer
COPY server.js /app/server.js

EXPOSE 8000
CMD ["node", "server.js"]
