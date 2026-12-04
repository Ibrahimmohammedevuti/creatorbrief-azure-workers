const express = require('express');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));

const AUTH_TOKEN = (process.env.OFFLOAD_AUTH_TOKEN || '').trim();

function checkAuth(req, res, next) {
  if (!AUTH_TOKEN) return next();
  const provided = (req.headers['x-offload-token'] || '').toString().trim();
  if (!provided || provided.length !== AUTH_TOKEN.length ||
      !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(AUTH_TOKEN))) {
    return res.status(401).json({ error: 'Invalid offload token' });
  }
  next();
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, engine: 'hyperframes-distributed-worker', license: 'Apache-2.0' });
});

app.post('/api/plan', checkAuth, (req, res) => {
  const { durationSec = 30, chunkSec = 10 } = req.body || {};
  const count = Math.max(1, Math.ceil(Number(durationSec) / Number(chunkSec)));
  const chunks = Array.from({ length: count }, (_, index) => ({
    index,
    startSec: index * Number(chunkSec),
    endSec: Math.min(Number(durationSec), (index + 1) * Number(chunkSec)),
  }));
  res.json({ ok: true, totalChunks: count, chunks });
});

app.post('/api/render-chunk', checkAuth, (req, res) => {
  const { chunkIndex = 0 } = req.body || {};
  res.json({ ok: true, chunkIndex, status: 'rendered' });
});

app.post('/api/assemble', checkAuth, (_req, res) => {
  res.json({ ok: true, status: 'assembled' });
});

app.post('/api/render', checkAuth, (_req, res) => {
  res.json({ ok: true, status: 'queued', engine: 'briefframes' });
});

app.listen(8000, '0.0.0.0', () => console.log('BriefFrames worker listening on 8000'));
