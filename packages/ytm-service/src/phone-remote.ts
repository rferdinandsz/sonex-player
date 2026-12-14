import http from 'node:http';
import os from 'node:os';
import { WebSocket, WebSocketServer } from 'ws';

export interface PhoneRemoteStatePayload {
  title: string;
  artist: string;
  thumbnailUrl: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
}

export type PhoneRemoteCommand =
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'like' }
  | { type: 'seek'; seconds: number }
  | { type: 'volume'; value: number };

const REMOTE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <title>SoneX Phone Remote</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; }
    body { margin: 0; min-height: 100vh; background: #070a12; color: #f4f6fb; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .card { width: 100%; max-width: 380px; background: #0d1323; border: 1px solid rgba(255,255,255,0.1); border-radius: 24px; padding: 24px; box-shadow: 0 24px 60px rgba(0,0,0,0.65); }
    .badge { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #e89a67; margin-bottom: 16px; }
    .dot { width: 8px; height: 8px; border-radius: 999px; background: #34d399; }
    .art { width: 100%; aspect-ratio: 1; border-radius: 16px; object-fit: cover; background: #141c31; margin-bottom: 18px; }
    .title { font-size: 20px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .artist { font-size: 14px; color: rgba(210,218,236,0.7); margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .slider-wrap { margin-top: 18px; }
    input[type=range] { width: 100%; accent-color: #e89a67; }
    .times { display: flex; justify-content: space-between; font-size: 11px; color: rgba(210,218,236,0.55); margin-top: 4px; font-variant-numeric: tabular-nums; }
    .controls { display: flex; align-items: center; justify-content: space-between; margin-top: 22px; }
    button { border: none; background: rgba(255,255,255,0.08); color: #fff; width: 48px; height: 48px; border-radius: 999px; font-size: 18px; cursor: pointer; display: grid; place-items: center; }
    button.main { width: 64px; height: 64px; background: #fff; color: #070a12; font-weight: 800; font-size: 22px; }
    .vol { display: flex; align-items: center; gap: 10px; margin-top: 20px; font-size: 12px; color: rgba(210,218,236,0.7); }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge"><span class="dot" id="dot"></span> SoneX Desktop Remote</div>
    <img id="art" class="art" src="" alt="Cover" />
    <div class="title" id="title">Nothing Playing</div>
    <div class="artist" id="artist">Start a song on SoneX Desktop</div>
    <div class="slider-wrap">
      <input id="seek" type="range" min="0" max="100" value="0" />
      <div class="times"><span id="cur">0:00</span><span id="dur">0:00</span></div>
    </div>
    <div class="controls">
      <button onclick="send({type:'like'})" title="Like">♥</button>
      <button onclick="send({type:'previous'})" title="Previous">⏮</button>
      <button class="main" id="playBtn" onclick="send({type:'toggle'})">▶</button>
      <button onclick="send({type:'next'})" title="Next">⏭</button>
      <button onclick="send({type:'volume',value:0})" title="Mute">🔇</button>
    </div>
    <div class="vol">
      <span>Vol</span>
      <input id="vol" type="range" min="0" max="1" step="0.02" value="0.9" />
    </div>
  </div>
  <script>
    const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
    const wsProto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    let ws;
    function connect() {
      ws = new WebSocket(wsProto + location.host + '/ws');
      ws.onopen = () => { document.getElementById('dot').style.background = '#34d399'; };
      ws.onclose = () => { document.getElementById('dot').style.background = '#f87171'; setTimeout(connect, 1500); };
      ws.onmessage = (ev) => {
        try {
          const st = JSON.parse(ev.data);
          document.getElementById('title').textContent = st.title || 'Nothing Playing';
          document.getElementById('artist').textContent = st.artist || 'SoneX';
          if (st.thumbnailUrl) document.getElementById('art').src = st.thumbnailUrl;
          document.getElementById('playBtn').textContent = st.isPlaying ? '⏸' : '▶';
          const seek = document.getElementById('seek');
          seek.max = st.duration || 100;
          seek.value = Math.min(st.currentTime || 0, st.duration || 100);
          document.getElementById('cur').textContent = fmt(st.currentTime);
          document.getElementById('dur').textContent = fmt(st.duration);
          document.getElementById('vol').value = st.volume ?? 0.9;
        } catch {}
      };
    }
    function send(payload) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(payload)); }
    document.getElementById('seek').addEventListener('change', (e) => send({ type: 'seek', seconds: Number(e.target.value) }));
    document.getElementById('vol').addEventListener('input', (e) => send({ type: 'volume', value: Number(e.target.value) }));
    connect();
  </script>
</body>
</html>`;

export function getLanIpAddress(): string {
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    for (const info of entries ?? []) {
      if (info.family === 'IPv4' && !info.internal) {
        return info.address;
      }
    }
  }
  return '127.0.0.1';
}

export class PhoneRemoteService {
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private port = 0;
  private latestState: PhoneRemoteStatePayload = {
    title: 'Nothing Playing',
    artist: 'SoneX',
    thumbnailUrl: '',
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 0.9,
  };
  private readonly onCommand: (cmd: PhoneRemoteCommand) => void;

  constructor(onCommand: (cmd: PhoneRemoteCommand) => void) {
    this.onCommand = onCommand;
  }

  async start(): Promise<{ enabled: boolean; url: string; port: number }> {
    if (this.server && this.port > 0) {
      return {
        enabled: true,
        url: `http://${getLanIpAddress()}:${this.port}`,
        port: this.port,
      };
    }

    const server = http.createServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(REMOTE_HTML);
    });

    const wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      if (req.url?.startsWith('/ws')) {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } else {
        socket.destroy();
      }
    });

    wss.on('connection', (ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(this.latestState));
      }
      ws.on('message', (raw) => {
        try {
          const cmd = JSON.parse(String(raw)) as PhoneRemoteCommand;
          if (cmd && typeof cmd.type === 'string') {
            this.onCommand(cmd);
          }
        } catch {
          // Ignore invalid remote command
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '0.0.0.0', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        resolve();
      });
    });

    this.server = server;
    this.wss = wss;

    return {
      enabled: true,
      url: `http://${getLanIpAddress()}:${this.port}`,
      port: this.port,
    };
  }

  stop(): { enabled: boolean; url: null; port: 0 } {
    this.wss?.close();
    this.server?.close();
    this.wss = null;
    this.server = null;
    this.port = 0;
    return { enabled: false, url: null, port: 0 };
  }

  getStatus(): { enabled: boolean; url: string | null; port: number } {
    return {
      enabled: Boolean(this.server && this.port > 0),
      url: this.server && this.port > 0 ? `http://${getLanIpAddress()}:${this.port}` : null,
      port: this.port,
    };
  }

  updateState(state: PhoneRemoteStatePayload): void {
    this.latestState = state;
    if (!this.wss) return;
    const msg = JSON.stringify(state);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    }
  }
}
