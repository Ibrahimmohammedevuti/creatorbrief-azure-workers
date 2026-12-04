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
  res.json({ ok: true, engine: 'briefmotion-render-worker' });
});

app.post('/api/render', checkAuth, (_req, res) => {
  res.json({ ok: true, status: 'queued', engine: 'briefmotion' });
});

app.listen(8000, '0.0.0.0', () => console.log('BriefMotion worker listening on 8000'));
