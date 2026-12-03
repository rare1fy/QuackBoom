// 《嘎嘎乱炸 · QuackBoom!》权威联机服务主入口（HTTP Gzip 单文件网页直出 + WebSocket 实时对战服）
// - 默认监听 0.0.0.0:8787（支持 PORT 环境变量）
// - 同端口直接提供压缩后的 dist/index.html（约 1MB），无需域名备案即可通过 http://<服务器IP>:8787 拉好友开测
// - 同时兼容 GitHub Pages / COS 远程静态包与微信小游戏 wx.connectSocket('wss://...') 跨域直连
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { WebSocket, WebSocketServer } from 'ws';
import type { ClientMsg, ServerMsg } from '../src/core/net/protocol';
import { todayDayKey } from '../src/core/worm/campaign';
import { getDailyRankedMaps, getDailyRotationRule } from '../src/core/worm/ranked';
import { Matchmaker, type ClientSession } from './matchmaker';

export interface QuackServerHandle {
  server: http.Server;
  wss: WebSocketServer;
  mm: Matchmaker;
  port: number;
  close: () => Promise<void>;
}

interface StaticCache {
  mtimeMs: number;
  raw: Buffer;
  gzip: Buffer;
}

export async function startQuackServer(opts?: {
  port?: number;
  host?: string;
  distHtmlPath?: string;
  botFallbackMs?: number;
  storePath?: string | null;
}): Promise<QuackServerHandle> {
  const portReq = opts?.port ?? Number(process.env.PORT ?? 8787);
  const host = opts?.host ?? process.env.HOST ?? '0.0.0.0';
  const botFallbackMs =
    opts?.botFallbackMs ??
    (process.env.MATCH_BOT_MS ? Number(process.env.MATCH_BOT_MS) : 10_000);

  const rootDir = process.cwd();
  const htmlPath = opts?.distHtmlPath ?? path.resolve(rootDir, 'dist/index.html');
  let staticCache: StaticCache | null = null;

  const getIndexHtml = (): StaticCache | null => {
    try {
      const st = fs.statSync(htmlPath);
      if (!staticCache || staticCache.mtimeMs !== st.mtimeMs) {
        const raw = fs.readFileSync(htmlPath);
        const gzip = zlib.gzipSync(raw, { level: 6 });
        staticCache = { mtimeMs: st.mtimeMs, raw, gzip };
      }
      return staticCache;
    } catch {
      return null;
    }
  };

  const mm = new Matchmaker({ botFallbackMs, storePath: opts?.storePath });
  mm.startLoop();
  const bootAt = Date.now();

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url ?? '/', 'http://localhost');
    if (urlObj.pathname === '/healthz' || urlObj.pathname === '/api/status') {
      const dayKey = todayDayKey();
      const body = JSON.stringify({
        ok: true,
        game: 'QuackBoom',
        online: mm.onlineCount(),
        rooms: mm.rooms.size,
        uptimeSec: Math.round((Date.now() - bootAt) / 1000),
        rankedMapsToday: getDailyRankedMaps(dayKey),
        rotationToday: getDailyRotationRule(dayKey).id,
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }

    if (urlObj.pathname === '/api/leaderboard') {
      const dayKey = todayDayKey();
      const lb = mm.store.getLeaderboard(30);
      const body = JSON.stringify({
        ok: true,
        season: 1,
        rankedMapsToday: getDailyRankedMaps(dayKey),
        rotationToday: getDailyRotationRule(dayKey),
        entries: lb.entries,
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }

    if (
      urlObj.pathname === '/' ||
      urlObj.pathname === '/index.html' ||
      urlObj.pathname === '/QuackBoom/' ||
      urlObj.pathname === '/QuackBoom'
    ) {
      const page = getIndexHtml();
      if (!page) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('QuackBoom Online Server is running. Run `npm run build` to serve dist/index.html here.');
        return;
      }
      const acceptEnc = String(req.headers['accept-encoding'] ?? '');
      if (acceptEnc.includes('gzip')) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Encoding': 'gzip',
          'Content-Length': page.gzip.length,
          'Cache-Control': 'no-cache',
        });
        res.end(page.gzip);
      } else {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': page.raw.length,
          'Cache-Control': 'no-cache',
        });
        res.end(page.raw);
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  });

  const wss = new WebSocketServer({
    server,
    maxPayload: 32 * 1024,
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws: WebSocket) => {
    aliveMap.set(ws, true);
    let session: ClientSession | null = null;

    const sendMsg = (msg: ServerMsg): void => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(msg));
        } catch {
          /* ignore broken pipe */
        }
      }
    };

    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    ws.on('message', (rawBuf) => {
      aliveMap.set(ws, true);
      let msg: ClientMsg;
      try {
        const txt = typeof rawBuf === 'string' ? rawBuf : rawBuf.toString('utf8');
        msg = JSON.parse(txt) as ClientMsg;
      } catch {
        return;
      }
      if (!msg || typeof msg.t !== 'string') return;

      if (msg.t === 'hello') {
        session = mm.handleHello(msg, sendMsg);
        return;
      }
      if (!session) return;
      mm.handleMessage(session, msg, Date.now());
    });

    ws.on('close', () => {
      if (session && session.sendFn === sendMsg) {
        mm.handleDisconnect(session);
      }
      session = null;
    });

    ws.on('error', () => {
      /* handled in close */
    });
  });

  // 底层 TCP/NAT 保活（防移动网络与云防火墙静默断连）
  const keepAliveTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (aliveMap.get(ws) === false) {
        try {
          ws.terminate();
        } catch {
          /* ignore */
        }
        continue;
      }
      aliveMap.set(ws, false);
      try {
        ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, 25_000);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(portReq, host, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : portReq;

  return {
    server,
    wss,
    mm,
    port: actualPort,
    close: async () => {
      clearInterval(keepAliveTimer);
      mm.stopLoop();
      for (const client of wss.clients) {
        try {
          client.close();
        } catch {
          /* ignore */
        }
      }
      await new Promise<void>((res) => wss.close(() => res()));
      await new Promise<void>((res) => server.close(() => res()));
    },
  };
}

// 直接作为主程序启动时监听端口
const isMain = (() => {
  try {
    const thisFile = fileURLToPath(import.meta.url);
    return process.argv[1] && path.resolve(process.argv[1]) === path.resolve(thisFile);
  } catch {
    return false;
  }
})();

if (isMain) {
  startQuackServer()
    .then((h) => {
      console.log(
        `[QuackBoom Server] Listening on http://0.0.0.0:${h.port} (WS: ws://0.0.0.0:${h.port}/ws)`,
      );
    })
    .catch((err) => {
      console.error('[QuackBoom Server] Failed to start:', err);
      process.exit(1);
    });
}
