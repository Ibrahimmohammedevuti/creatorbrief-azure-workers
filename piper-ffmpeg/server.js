const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const multer = require('multer');
const { spawn, execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const app = express();

app.use(
  cors({
    origin: '*',
    exposedHeaders: ['X-Actual-Voice', 'X-Actual-Engine', 'X-Voice-Label'],
  })
);
app.use(express.json({ limit: '60mb' }));

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

const AUTH_TOKEN = (process.env.OFFLOAD_AUTH_TOKEN || '').trim();
const PIPER_BIN = process.env.PIPER_BIN || '/opt/piper/piper';
const VOICES_DIR = process.env.VOICES_DIR || '/app/voices';

const VOICE_CATALOG = {
  'en_US-ryan-medium': {
    id: 'en_US-ryan-medium',
    label: 'Ryan - US Male Narrator',
    file: 'en_US-ryan-medium.onnx',
  },
  'en_US-amy-medium': {
    id: 'en_US-amy-medium',
    label: 'Amy - US Female Crisp',
    file: 'en_US-amy-medium.onnx',
  },
  'en_US-lessac-medium': {
    id: 'en_US-lessac-medium',
    label: 'Lessac - US Studio Female',
    file: 'en_US-lessac-medium.onnx',
  },
  'en_GB-alba-medium': {
    id: 'en_GB-alba-medium',
    label: 'Alba - UK Scottish Female',
    file: 'en_GB-alba-medium.onnx',
  },
  'en_GB-northern_english_male-medium': {
    id: 'en_GB-northern_english_male-medium',
    label: 'Northern - UK Male Documentary',
    file: 'en_GB-northern_english_male-medium.onnx',
  },
};

function resolveVoice(rawVoice) {
  const key = String(rawVoice || '').trim();
  if (VOICE_CATALOG[key]) return VOICE_CATALOG[key];

  const normalized = key.toLowerCase();
  if (normalized.includes('amy')) return VOICE_CATALOG['en_US-amy-medium'];
  if (normalized.includes('lessac')) return VOICE_CATALOG['en_US-lessac-medium'];
  if (normalized.includes('alba')) return VOICE_CATALOG['en_GB-alba-medium'];
  if (normalized.includes('northern') || normalized.includes('uk_male') || normalized.includes('british_male')) {
    return VOICE_CATALOG['en_GB-northern_english_male-medium'];
  }
  if (normalized.includes('ryan') || normalized === '' || normalized === 'default') {
    return VOICE_CATALOG['en_US-ryan-medium'];
  }

  return null;
}

function getInstalledVoices() {
  return Object.values(VOICE_CATALOG).map((v) => {
    const modelPath = path.join(VOICES_DIR, v.file);
    const configPath = `${modelPath}.json`;
    return {
      id: v.id,
      label: v.label,
      installed: fs.existsSync(modelPath) && fs.existsSync(configPath),
    };
  });
}

function checkAuth(req, res, next) {
  if (!AUTH_TOKEN) return next();
  const provided = (req.headers['x-offload-token'] || '').toString().trim();
  if (
    !provided ||
    provided.length !== AUTH_TOKEN.length ||
    !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(AUTH_TOKEN))
  ) {
    return res.status(401).json({ ok: false, error: 'Invalid offload token' });
  }
  next();
}

function writeDataUrlToFile(dataUrl, basePath) {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl || '');
  if (!match) return null;
  const mime = match[1].toLowerCase();
  let ext = '.bin';
  if (mime.includes('mp4')) ext = '.mp4';
  else if (mime.includes('webm')) ext = '.webm';
  else if (mime.includes('wav')) ext = '.wav';
  else if (mime.includes('mpeg') || mime.includes('mp3')) ext = '.mp3';
  else if (mime.includes('ogg')) ext = '.ogg';
  const outPath = `${basePath}${ext}`;
  fs.writeFileSync(outPath, Buffer.from(match[2], 'base64'));
  return { filePath: outPath, mime };
}

function synthesizeWithPiper({ text, modelPath, configPath, speed, wavPath }) {
  return new Promise((resolve, reject) => {
    const safeSpeed = Math.min(2.0, Math.max(0.5, Number(speed) || 1.0));
    // Piper's length_scale is inverse of playback speed (1.25x speed => 0.80 length_scale)
    const lengthScale = (1 / safeSpeed).toFixed(3);

    const proc = spawn(
      PIPER_BIN,
      [
        '--model', modelPath,
        '--config', configPath,
        '--length_scale', lengthScale,
        '--output_file', wavPath,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    );

    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-2000);
    });

    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 44) {
        resolve();
      } else {
        reject(new Error(`Piper exited with code ${code}: ${stderr || 'empty audio output'}`));
      }
    });

    proc.stdin.on('error', () => {});
    proc.stdin.end(`${text.trim()}\n`);
  });
}

// Health check with live verification of all 5 bundled ONNX models
app.get('/health', (_req, res) => {
  const voices = getInstalledVoices();
  const readyCount = voices.filter((v) => v.installed).length;
  res.json({
    ok: readyCount === 5,
    engine: 'studiovoice-express-piper-ffmpeg',
    readyVoicesCount: readyCount,
    voices,
    ffmpeg: true,
  });
});

app.get('/api/voices', checkAuth, (_req, res) => {
  res.json({ ok: true, voices: getInstalledVoices() });
});

// Synthesize speech using the exact requested Piper voice
app.post('/api/tts', checkAuth, async (req, res) => {
  const {
    text = '',
    voice = 'en_US-ryan-medium',
    persona = null,
    speed = 1.0,
    format = 'wav',
    returnBase64 = false,
  } = req.body || {};

  const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    return res.status(400).json({ ok: false, error: 'Text is required for TTS synthesis.' });
  }
  if (cleanText.length > 15000) {
    return res.status(400).json({ ok: false, error: 'Text exceeds 15,000 character single-request limit.' });
  }

  const requested = persona || voice || 'en_US-ryan-medium';
  const resolved = resolveVoice(requested);
  if (!resolved) {
    return res.status(400).json({
      ok: false,
      error: `Unsupported Express voice "${requested}". Available: ${Object.keys(VOICE_CATALOG).join(', ')}`,
    });
  }

  const modelPath = path.join(VOICES_DIR, resolved.file);
  const configPath = `${modelPath}.json`;
  if (!fs.existsSync(modelPath) || !fs.existsSync(configPath)) {
    return res.status(500).json({
      ok: false,
      error: `Voice model ${resolved.id} is missing from container disk.`,
    });
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-piper-'));
  const wavPath = path.join(workDir, 'out.wav');
  const mp3Path = path.join(workDir, 'out.mp3');

  try {
    await synthesizeWithPiper({
      text: cleanText,
      modelPath,
      configPath,
      speed,
      wavPath,
    });

    const wantMp3 = String(format).toLowerCase() === 'mp3';
    let finalPath = wavPath;
    let mimeType = 'audio/wav';

    if (wantMp3) {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i', wavPath,
        '-codec:a', 'libmp3lame',
        '-b:a', '128k',
        mp3Path,
      ]);
      finalPath = mp3Path;
      mimeType = 'audio/mpeg';
    }

    const audioBuffer = fs.readFileSync(finalPath);
    res.setHeader('X-Actual-Voice', resolved.id);
res.setHeader('X-Voice-Label', resolved.label.replace(/[^\x20-\x7E]/g, '-'));
res.setHeader('X-Actual-Engine', 'piper-express');
   

    if (returnBase64) {
      return res.json({
        ok: true,
        engine: 'piper-express',
        voiceId: resolved.id,
        voiceLabel: resolved.label,
        mimeType,
        audioDataUrl: `data:${mimeType};base64,${audioBuffer.toString('base64')}`,
      });
    }

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${resolved.id}.${wantMp3 ? 'mp3' : 'wav'}"`);
    return res.send(audioBuffer);
  } catch (err) {
    console.error('Piper TTS failed:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Piper synthesis failed' });
  } finally {
    try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
  }
});

// Fast low-RAM FFmpeg MP4 muxer (accepts JSON data URLs or multipart form uploads)
app.post(
  '/api/mux-mp4',
  checkAuth,
  upload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'audio', maxCount: 1 },
    { name: 'music', maxCount: 1 },
  ]),
  async (req, res) => {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-mux-'));
    const uploadedFiles = [];

    try {
      let videoPath = null;
      let audioPath = null;
      let musicPath = null;

      if (req.files && req.files.video && req.files.video[0]) {
        videoPath = req.files.video[0].path;
        uploadedFiles.push(videoPath);
      } else if (req.body && req.body.videoDataUrl) {
        const w = writeDataUrlToFile(req.body.videoDataUrl, path.join(workDir, 'video'));
        videoPath = w ? w.filePath : null;
      }

      if (req.files && req.files.audio && req.files.audio[0]) {
        audioPath = req.files.audio[0].path;
        uploadedFiles.push(audioPath);
      } else if (req.body && req.body.audioDataUrl) {
        const w = writeDataUrlToFile(req.body.audioDataUrl, path.join(workDir, 'audio'));
        audioPath = w ? w.filePath : null;
      }

      if (req.files && req.files.music && req.files.music[0]) {
        musicPath = req.files.music[0].path;
        uploadedFiles.push(musicPath);
      } else if (req.body && req.body.bgMusicDataUrl) {
        const w = writeDataUrlToFile(req.body.bgMusicDataUrl, path.join(workDir, 'music'));
        musicPath = w ? w.filePath : null;
      }

      if (!videoPath) {
        return res.status(400).json({ ok: false, error: 'A video file or videoDataUrl is required.' });
      }

      const bgVol = Math.min(1.0, Math.max(0.02, Number(req.body?.bgMusicVolume) || 0.16));
      const outPath = path.join(workDir, 'muxed.mp4');

      if (audioPath && musicPath) {
        await execFileAsync('ffmpeg', [
          '-y',
          '-i', videoPath,
          '-i', audioPath,
          '-stream_loop', '-1', '-i', musicPath,
          '-filter_complex', `[2:a]volume=${bgVol}[bg];[1:a][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
          '-map', '0:v:0', '-map', '[aout]',
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
          '-shortest', '-movflags', '+faststart',
          outPath,
        ]);
      } else if (audioPath) {
        await execFileAsync('ffmpeg', [
          '-y',
          '-i', videoPath,
          '-i', audioPath,
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
          '-shortest', '-movflags', '+faststart',
          outPath,
        ]);
      } else {
        await execFileAsync('ffmpeg', [
          '-y',
          '-i', videoPath,
          '-c', 'copy', '-movflags', '+faststart',
          outPath,
        ]);
      }

      const mp4Buffer = fs.readFileSync(outPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', 'attachment; filename="creatorbrief-muxed.mp4"');
      return res.send(mp4Buffer);
    } catch (err) {
      console.error('FFmpeg mux failed:', err);
      return res.status(500).json({ ok: false, error: err?.stderr || err?.message || 'FFmpeg mux failed' });
    } finally {
      for (const f of uploadedFiles) {
        try { fs.unlinkSync(f); } catch {}
      }
      try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
    }
  }
);

app.listen(8000, '0.0.0.0', () => {
  const ready = getInstalledVoices().filter((v) => v.installed).length;
  console.log(`Piper-FFmpeg listening on 8000 (${ready}/5 voices ready)`);
});
