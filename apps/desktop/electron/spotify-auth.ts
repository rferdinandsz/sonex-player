import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, safeStorage, session } from 'electron';
import type { SpotifyStoredSession, YtmService } from '@player/ytm-service';

const require = createRequire(import.meta.url);
const SPOTIFY_PARTITION = 'persist:sonex-spotify';

interface EncryptedBlob {
  encryptedBase64?: string;
  plainJson?: string;
}

function getSpotifySessionPath(): string {
  return path.join(app.getPath('userData'), 'sonex-sp-session.json');
}

export async function loadSavedSpotifySession(ytm: YtmService): Promise<void> {
  try {
    const raw = await fsp.readFile(getSpotifySessionPath(), 'utf8');
    const parsed = JSON.parse(raw) as EncryptedBlob;
    let json = '';
    if (parsed.encryptedBase64 && safeStorage.isEncryptionAvailable()) {
      json = safeStorage.decryptString(Buffer.from(parsed.encryptedBase64, 'base64'));
    } else if (parsed.plainJson) {
      json = parsed.plainJson;
    }
    if (json) {
      ytm.spotify.restoreSession(JSON.parse(json) as SpotifyStoredSession);
    }
  } catch {
    // No saved Spotify session yet
  }
}

export async function saveSpotifySession(ytm: YtmService): Promise<void> {
  const data = JSON.stringify(ytm.spotify.getStoredSession());
  const payload: EncryptedBlob = safeStorage.isEncryptionAvailable()
    ? { encryptedBase64: safeStorage.encryptString(data).toString('base64') }
    : { plainJson: data };
  await fsp.writeFile(getSpotifySessionPath(), JSON.stringify(payload, null, 2), 'utf8');
}

export async function clearSavedSpotifySession(ytm: YtmService): Promise<void> {
  ytm.spotify.clearSession();
  await fsp.unlink(getSpotifySessionPath()).catch(() => {});
  await session.fromPartition(SPOTIFY_PARTITION).clearStorageData({ storages: ['cookies'] }).catch(() => {});
}

export interface SpotifyBrowserAuthResult {
  spDcCookie?: string;
  accessToken: string;
  accessTokenExpiresAt: number;
  clientToken?: string;
  clientTokenExpiresAt?: number;
  appVersion?: string;
}

async function openExternalBrowserSpotifySignIn(
  browserExe: string,
  debugPort: number
): Promise<SpotifyBrowserAuthResult> {
  const { WebSocket: WsClient } = require('ws') as {
    WebSocket: new (url: string) => {
      once: (ev: string, fn: (...args: any[]) => void) => void;
      on: (ev: string, fn: (data: Buffer | string) => void) => void;
      send: (payload: string) => void;
      close: () => void;
    };
  };

  const profileDir = path.join(os.tmpdir(), `sonex-sp-auth-${Date.now()}`);
  await fsp.mkdir(profileDir, { recursive: true });

  const authUrl =
    'https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F';

  const proc = spawn(
    browserExe,
    [
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${debugPort}`,
      '--remote-debugging-address=127.0.0.1',
      '--remote-allow-origins=*',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-background-mode',
      '--no-service-autorun',
      '--disable-features=msImplicitSignin',
      '--new-window',
      authUrl,
    ],
    {
      stdio: 'ignore',
      detached: false,
    }
  );

  return new Promise((resolve, reject) => {
    let settled = false;
    let pollTimer: NodeJS.Timeout | null = null;
    let settleTimer: NodeJS.Timeout | null = null;
    let activeWs: InstanceType<typeof WsClient> | null = null;
    let attachedTargetUrl = '';
    let capturedToken = '';
    let capturedClientToken = '';
    let capturedAppVersion = '';
    let spDc = '';

    const cleanup = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      try {
        activeWs?.close();
      } catch {
        // ignore
      }
      try {
        if (!proc.killed) proc.kill();
      } catch {
        // ignore
      }
      void fsp.rm(profileDir, { recursive: true, force: true }).catch(() => {});
    };

    const resolveSession = () => {
      if (settled || !capturedToken || !spDc) return;
      settled = true;
      cleanup();
      resolve({
        spDcCookie: spDc,
        accessToken: capturedToken,
        accessTokenExpiresAt: Date.now() + 50 * 60 * 1000,
        clientToken: capturedClientToken || undefined,
        clientTokenExpiresAt: capturedClientToken ? Date.now() + 30 * 60 * 1000 : undefined,
        appVersion: capturedAppVersion || undefined,
      });
    };

    const tryFinish = () => {
      if (settled || !capturedToken || !spDc) return;
      if (capturedClientToken) {
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(resolveSession, 450);
        return;
      }
      if (!settleTimer) {
        settleTimer = setTimeout(resolveSession, 2400);
      }
    };

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const attachToSpotifyPage = (wsUrl: string) => {
      if (attachedTargetUrl === wsUrl) return;
      attachedTargetUrl = wsUrl;
      try {
        activeWs?.close();
      } catch {
        // ignore
      }
      const ws = new WsClient(wsUrl);
      activeWs = ws;

      ws.once('open', () => {
        ws.send(JSON.stringify({ id: 1, method: 'Network.enable' }));
        ws.send(JSON.stringify({ id: 2, method: 'Network.getAllCookies' }));
      });

      ws.on('message', (data: Buffer | string) => {
        if (settled) return;
        try {
          const msg = JSON.parse(data.toString()) as {
            id?: number;
            method?: string;
            params?: {
              request?: { url?: string; headers?: Record<string, string> };
            };
            result?: { cookies?: Array<{ name: string; value: string; domain: string }> };
          };

          if (msg.id === 2 && msg.result?.cookies) {
            const dc = msg.result.cookies.find(
              (c) => (c.domain || '').includes('spotify.com') && c.name === 'sp_dc' && c.value
            );
            if (dc) {
              spDc = dc.value;
              tryFinish();
            }
          }

          if (msg.method === 'Network.requestWillBeSent') {
            const reqUrl = msg.params?.request?.url ?? '';
            const headers = msg.params?.request?.headers ?? {};
            const authHeader = headers.authorization || headers.Authorization || '';
            const cToken = headers['client-token'] || headers['Client-Token'] || '';
            const appVer = headers['spotify-app-version'] || headers['Spotify-App-Version'] || '';
            if (
              authHeader.startsWith('Bearer ') &&
              (reqUrl.includes('api-partner.spotify.com') || reqUrl.includes('api.spotify.com'))
            ) {
              capturedToken = authHeader.slice(7).trim();
              if (cToken) capturedClientToken = cToken.trim();
              if (appVer) capturedAppVersion = appVer.trim();
              ws.send(JSON.stringify({ id: 2, method: 'Network.getAllCookies' }));
              tryFinish();
            }
          }
        } catch {
          // ignore malformed event
        }
      });

      ws.once('error', () => {
        if (attachedTargetUrl === wsUrl) attachedTargetUrl = '';
      });
    };

    const pollCdp = async () => {
      if (settled) return;
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`, {
          signal: AbortSignal.timeout(1200),
        });
        if (!res.ok) return;
        const targets = (await res.json()) as Array<{
          type?: string;
          url?: string;
          webSocketDebuggerUrl?: string;
        }>;
        const spPage = targets.find(
          (t) =>
            t.type === 'page' &&
            Boolean(
              t.url?.startsWith('https://open.spotify.com') ||
                t.url?.startsWith('https://accounts.spotify.com')
            ) &&
            Boolean(t.webSocketDebuggerUrl)
        );
        if (spPage?.webSocketDebuggerUrl) {
          attachToSpotifyPage(spPage.webSocketDebuggerUrl);
          if (activeWs) {
            activeWs.send(JSON.stringify({ id: 2, method: 'Network.getAllCookies' }));
          }
        }
      } catch {
        // Browser still booting or closed
      }
    };

    pollTimer = setInterval(() => {
      void pollCdp();
    }, 350);

    proc.once('error', (err) => finishError(err));
    proc.once('exit', () => {
      if (settled) return;
      if (capturedToken && spDc) {
        resolveSession();
      } else {
        finishError(new Error('Sign-in browser closed before completing Spotify login.'));
      }
    });
  });
}

async function openElectronSpotifySignIn(
  mainWindow: BrowserWindow | null
): Promise<SpotifyBrowserAuthResult> {
  const ses = session.fromPartition(SPOTIFY_PARTITION);
  await ses.clearStorageData({ storages: ['cookies'] }).catch(() => {});

  return new Promise((resolve, reject) => {
    let settled = false;
    let settleTimer: NodeJS.Timeout | null = null;
    let capturedToken = '';
    let capturedClientToken = '';
    let capturedAppVersion = '';
    let spDc = '';

    const authWin = new BrowserWindow({
      width: 960,
      height: 740,
      parent: mainWindow ?? undefined,
      title: 'Connect Spotify — SoneX',
      backgroundColor: '#0f0f0f',
      autoHideMenuBar: true,
      webPreferences: {
        partition: SPOTIFY_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    const cleanup = () => {
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      ses.webRequest.onBeforeSendHeaders(
        { urls: ['https://api.spotify.com/*', 'https://api-partner.spotify.com/*'] },
        null
      );
    };

    const resolveSession = () => {
      if (settled || !capturedToken || !spDc) return;
      settled = true;
      cleanup();
      if (!authWin.isDestroyed()) authWin.close();
      resolve({
        spDcCookie: spDc,
        accessToken: capturedToken,
        accessTokenExpiresAt: Date.now() + 50 * 60 * 1000,
        clientToken: capturedClientToken || undefined,
        clientTokenExpiresAt: capturedClientToken ? Date.now() + 30 * 60 * 1000 : undefined,
        appVersion: capturedAppVersion || undefined,
      });
    };

    const tryFinish = () => {
      if (settled || !capturedToken || !spDc) return;
      if (capturedClientToken) {
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(resolveSession, 450);
        return;
      }
      if (!settleTimer) {
        settleTimer = setTimeout(resolveSession, 2400);
      }
    };

    ses.webRequest.onBeforeSendHeaders(
      { urls: ['https://api.spotify.com/*', 'https://api-partner.spotify.com/*'] },
      (details, callback) => {
        const auth =
          details.requestHeaders.Authorization || details.requestHeaders.authorization || '';
        const cToken =
          details.requestHeaders['client-token'] || details.requestHeaders['Client-Token'] || '';
        const appVer =
          details.requestHeaders['spotify-app-version'] ||
          details.requestHeaders['Spotify-App-Version'] ||
          '';
        if (auth.startsWith('Bearer ')) {
          capturedToken = auth.slice(7).trim();
          if (cToken) capturedClientToken = cToken.trim();
          if (appVer) capturedAppVersion = appVer.trim();
          void ses.cookies.get({ name: 'sp_dc' }).then((cookies) => {
            if (cookies[0]?.value) {
              spDc = cookies[0].value;
              tryFinish();
            }
          });
        }
        callback({ requestHeaders: details.requestHeaders });
      }
    );

    authWin.on('closed', () => {
      cleanup();
      if (!settled) {
        settled = true;
        reject(new Error('Spotify sign-in was cancelled.'));
      }
    });

    void authWin.loadURL(
      'https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F'
    );
  });
}

export async function openSpotifySignInWindow(
  browserExe: string | null,
  debugPort: number,
  mainWindow: BrowserWindow | null
): Promise<SpotifyBrowserAuthResult> {
  if (browserExe) {
    return openExternalBrowserSpotifySignIn(browserExe, debugPort);
  }
  return openElectronSpotifySignIn(mainWindow);
}
