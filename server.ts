import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import type { Attachment } from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve('uploads');
const FIREBASE_CONFIG_PATH = path.resolve('firebase-applet-config.json');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

let firebaseApiKey = '';
if (fs.existsSync(FIREBASE_CONFIG_PATH)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8')) as { apiKey?: string };
    firebaseApiKey = parsed.apiKey || '';
  } catch {
    firebaseApiKey = '';
  }
}

async function verifyFirebaseIdToken(idToken: string): Promise<boolean> {
  if (!firebaseApiKey || !idToken) return false;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { users?: Array<{ localId?: string }> };
    return Boolean(data.users && data.users.length > 0 && data.users[0].localId);
  } catch {
    return false;
  }
}

const app = express();
const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  maxHttpBufferSize: 1e6,
});

app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

async function requireFirebaseAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Sign in required.' });
    return;
  }
  const valid = await verifyFirebaseIdToken(token);
  if (!valid) {
    res.status(403).json({ error: 'Invalid or expired session.' });
    return;
  }
  next();
}

app.post('/api/upload', requireFirebaseAuth, (req: Request, res: Response) => {
  const { filename, dataUrl } = req.body || {};
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.includes(';base64,')) {
    res.status(400).json({ error: 'Invalid file data.' });
    return;
  }

  const [meta, base64Data] = dataUrl.split(';base64,');
  const mime = meta.replace('data:', '').toLowerCase();
  const allowedMimes: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'application/pdf': '.pdf',
    'text/plain': '.txt',
    'application/zip': '.zip',
  };

  let ext = allowedMimes[mime];
  if (!ext && typeof filename === 'string') {
    const rawExt = path.extname(filename).toLowerCase();
    if (
      ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.mp4', '.webm', '.pdf', '.txt', '.zip'].includes(
        rawExt,
      )
    ) {
      ext = rawExt;
    }
  }
  if (!ext) {
    res.status(400).json({ error: 'Unsupported file format.' });
    return;
  }

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.length > 6 * 1024 * 1024) {
    res.status(400).json({ error: 'File exceeds the 6 MB limit.' });
    return;
  }

  const safeName = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, safeName), buffer);

  const isImage = ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext);
  const isVideo = ['.mp4', '.webm'].includes(ext);

  const attachment: Attachment = {
    url: `/uploads/${safeName}`,
    type: isImage ? 'image' : isVideo ? 'video' : 'file',
    name: path.basename(typeof filename === 'string' && filename ? filename : safeName),
  };

  res.json(attachment);
});

// Lightweight ephemeral typing events via Socket.IO (no Firestore writes per keystroke)
io.on('connection', (socket) => {
  socket.on('typing', (payload: { channelId: string; username: string; isTyping: boolean }) => {
    if (!payload?.channelId || !payload?.username) return;
    socket.broadcast.emit('user_typing', {
      channelId: String(payload.channelId).slice(0, 24),
      username: String(payload.username).slice(0, 24),
      isTyping: Boolean(payload.isTyping),
    });
  });
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SahbiCord server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
