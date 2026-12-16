import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, existsSync } from 'node:fs';
import http from 'node:http';
import fsp from 'node:fs/promises';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  safeStorage,
  session,
  shell,
  Tray,
} from 'electron';
import {
  sanitizeFilename,
  type DownloadFormat,
  type DownloadQuality,
  type ExportAudioRequest,
  type LocalTagEditInput,
  type ReleaseManifest,
  type SearchSource,
  type TakeoutImportResult,
  type Track,
  type UpdateDownloadProgress,
  type YouTubeMusicConnectionStatus,
  type YouTubeMusicSyncResult,
} from '@player/core';
import {
  createPlatformHttpServer,
  downloadTrackWithFormat,
  exportAudioWithEffects,
  handleAudioStreamProxy,
  parseCookiesInput,
  PhoneRemoteService,
  type PhoneRemoteStatePayload,
  YtmService,
} from '@player/ytm-service';
import { LocalLibraryStore } from './local-library.js';
import { OfflineDiskStore } from './offline-store.js';
import {
  clearSavedSpotifySession,
  loadSavedSpotifySession,
  openSpotifySignInWindow,
  saveSpotifySession,
} from './spotify-auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let streamServer: http.Server | null = null;
let rendererServer: http.Server | null = null;
let rendererOrigin: string | null = null;
let embeddedPlatformServer: http.Server | null = null;
let streamPort = 0;
let isQuitting = false;
let isMiniMode = false;
let normalWasMaximized = false;
let miniAlwaysOnTop = true;
let normalBounds: Electron.Rectangle = { x: 100, y: 100, width: 1240, height: 800 };

let ytm: YtmService;
let offlineStore: OfflineDiskStore;
let localLibrary: LocalLibraryStore;
let phoneRemote: PhoneRemoteService;
let ytmConnectionStatus: YouTubeMusicConnectionStatus = { connected: false };

const YTM_PARTITION = 'persist:sonex-ytmusic';
const CHROME_DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

interface StoredYouTubeSession {
  encryptedBase64?: string;
  plainCookie?: string;
  status: YouTubeMusicConnectionStatus;
}

function getYtmSessionFilePath(): string {
  return path.join(app.getPath('userData'), 'ytmusic-session.json');
}

function hasYouTubeAuthCookies(cookieHeader: string): boolean {
  const hasSap = /(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID|__Secure-1PAPISID)=/i.test(cookieHeader);
  const hasSid = /(?:^|;\s*)(?:SID|__Secure-3PSID|__Secure-1PSID)=/i.test(cookieHeader);
  return hasSap && hasSid;
}

function isMusicYouTubeUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    return new URL(rawUrl).hostname === 'music.youtube.com';
  } catch {
    return false;
  }
}

async function saveYouTubeSession(
  cookieHeader: string,
  status: YouTubeMusicConnectionStatus
): Promise<void> {
  ytmConnectionStatus = status;
  const payload: StoredYouTubeSession = { status };
  if (cookieHeader) {
    if (safeStorage.isEncryptionAvailable()) {
      payload.encryptedBase64 = safeStorage.encryptString(cookieHeader).toString('base64');
    } else {
      payload.plainCookie = cookieHeader;
    }
  }
  await fsp.writeFile(getYtmSessionFilePath(), JSON.stringify(payload, null, 2), 'utf8');
}

async function loadSavedYouTubeSession(): Promise<void> {
  try {
    const raw = await fsp.readFile(getYtmSessionFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as StoredYouTubeSession;
    let cookie = '';
    if (parsed.encryptedBase64 && safeStorage.isEncryptionAvailable()) {
      cookie = safeStorage.decryptString(Buffer.from(parsed.encryptedBase64, 'base64'));
    } else if (parsed.plainCookie) {
      cookie = parsed.plainCookie;
    }
    if (cookie && hasYouTubeAuthCookies(cookie)) {
      ytm.setCookie(cookie);
      ytmConnectionStatus = { ...parsed.status, connected: true };
    } else {
      ytmConnectionStatus = { connected: false };
    }
  } catch {
    ytmConnectionStatus = { connected: false };
  }
}

async function readPartitionYouTubeCookies(ses: Electron.Session): Promise<string> {
  const cookies = await ses.cookies.get({});
  const googlePairs = new Map<string, string>();
  const youtubePairs = new Map<string, string>();
  for (const c of cookies) {
    const dom = (c.domain || '').toLowerCase();
    if (!dom.includes('youtube.com') && !dom.includes('google.com')) continue;
    if (dom.includes('youtube.com')) youtubePairs.set(c.name, c.value);
    else googlePairs.set(c.name, c.value);
  }
  const merged = new Map<string, string>([...googlePairs.entries(), ...youtubePairs.entries()]);
  const pairs = Array.from(merged.entries()).map(([k, v]) => `${k}=${v}`);
  const sapIdx = pairs.findIndex((p) => p.startsWith('SAPISID='));
  if (sapIdx > 0) {
    const [sap] = pairs.splice(sapIdx, 1);
    pairs.unshift(sap);
  }
  return pairs.join('; ');
}

async function persistCookieAndSync(
  cookieHeader: string,
  method: 'browser' | 'cookies_txt'
): Promise<YouTubeMusicSyncResult> {
  if (!hasYouTubeAuthCookies(cookieHeader)) {
    throw new Error('No signed-in Google / YouTube Music session cookies were found.');
  }
  ytm.setCookie(cookieHeader);
  const sync = await ytm.getAccountLibrarySync();
  const status: YouTubeMusicConnectionStatus = {
    connected: true,
    accountName: sync.accountName ?? 'YouTube Music User',
    accountHandle: sync.accountHandle,
    avatarUrl: sync.avatarUrl,
    likedCount: sync.likedTracks.length,
    playlistCount: sync.playlists.length,
    lastSyncedAt: Date.now(),
    method,
  };
  await saveYouTubeSession(cookieHeader, status);
  return {
    status,
    likedTracks: sync.likedTracks,
    playlists: sync.playlists,
  };
}

function getWindowsDefaultBrowserExe(): string | null {
  if (process.platform !== 'win32') return null;
  try {
    const choiceOut = execFileSync(
      'reg',
      [
        'query',
        'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice',
        '/v',
        'ProgId',
      ],
      { encoding: 'utf8', windowsHide: true }
    );
    const progIdMatch = /ProgId\s+REG_SZ\s+([^\r\n]+)/i.exec(choiceOut);
    const progId = progIdMatch?.[1]?.trim();
    if (!progId) return null;

    const cmdOut = execFileSync(
      'reg',
      ['query', `HKCR\\${progId}\\shell\\open\\command`, '/ve'],
      { encoding: 'utf8', windowsHide: true }
    );
    const exeMatch = /REG_SZ\s+(?:"([^"]+\.exe)"|([^\s"]+\.exe))/i.exec(cmdOut);
    const exePath = (exeMatch?.[1] || exeMatch?.[2] || '').trim();
    if (exePath && existsSync(exePath)) {
      return exePath;
    }
  } catch {
    // Fallback to standard browser paths below
  }
  return null;
}

function isChromiumExe(exePath: string): boolean {
  const base = path.basename(exePath).toLowerCase();
  return (
    base.includes('chrome') ||
    base.includes('msedge') ||
    base.includes('brave') ||
    base.includes('vivaldi') ||
    base.includes('opera') ||
    base.includes('chromium')
  );
}

function findChromiumBrowser(): string | null {
  const defaultExe = getWindowsDefaultBrowserExe();
  if (defaultExe && isChromiumExe(defaultExe)) {
    return defaultExe;
  }

  const candidates: string[] = [];
  if (process.platform === 'win32') {
    const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
    const pfx86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const localApp = process.env['LocalAppData'] || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pfx86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(localApp, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(pfx86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/brave-browser',
      '/usr/bin/microsoft-edge'
    );
  }
  return candidates.find((p) => existsSync(p)) ?? null;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(() => {
        if (port > 0) resolve(port);
        else reject(new Error('Failed to allocate debug port.'));
      });
    });
  });
}

async function fetchCdpCookies(wsUrl: string): Promise<string> {
  const { WebSocket: WsClient } = require('ws') as {
    WebSocket: new (url: string) => {
      once: (ev: string, fn: (...args: any[]) => void) => void;
      on: (ev: string, fn: (data: Buffer | string) => void) => void;
      send: (payload: string) => void;
      close: () => void;
    };
  };
  return new Promise((resolve, reject) => {
    const ws = new WsClient(wsUrl);
    let networkCookies: Array<{ name: string; value: string; domain: string }> | null = null;
    let storageCookies: Array<{ name: string; value: string; domain: string }> | null = null;

    const finalize = () => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      const combined = [...(networkCookies ?? []), ...(storageCookies ?? [])];
      const googlePairs = new Map<string, string>();
      const youtubePairs = new Map<string, string>();
      for (const c of combined) {
        if (!c?.name || c.value === undefined) continue;
        const dom = (c.domain || '').toLowerCase();
        if (!dom.includes('youtube.com') && !dom.includes('google.com')) continue;
        if (dom.includes('youtube.com')) youtubePairs.set(c.name, c.value);
        else googlePairs.set(c.name, c.value);
      }
      const merged = new Map<string, string>([...googlePairs.entries(), ...youtubePairs.entries()]);
      // Fallback SAPISID from __Secure-3PAPISID if Edge only stored secure SAPISID variant
      if (!merged.has('SAPISID')) {
        const secSap = merged.get('__Secure-3PAPISID') || merged.get('__Secure-1PAPISID');
        if (secSap) merged.set('SAPISID', secSap);
      }
      const pairs = Array.from(merged.entries()).map(([k, v]) => `${k}=${v}`);
      // Place SAPISID first so youtubei.js getCookie regex `(^|s?)SAPISID=` matches reliably
      const sapIdx = pairs.findIndex((p) => p.startsWith('SAPISID='));
      if (sapIdx > 0) {
        const [sap] = pairs.splice(sapIdx, 1);
        pairs.unshift(sap);
      }
      resolve(pairs.join('; '));
    };

    const timer = setTimeout(() => {
      if (networkCookies || storageCookies) {
        finalize();
        return;
      }
      try {
        ws.close();
      } catch {
        // ignore
      }
      reject(new Error('CDP cookie request timed out.'));
    }, 3000);

    ws.once('open', () => {
      ws.send(JSON.stringify({ id: 1, method: 'Network.getAllCookies' }));
      ws.send(JSON.stringify({ id: 2, method: 'Storage.getCookies' }));
    });
    ws.on('message', (data: Buffer | string) => {
      try {
        const msg = JSON.parse(data.toString()) as {
          id?: number;
          result?: { cookies?: Array<{ name: string; value: string; domain: string }> };
        };
        if (msg.id === 1) {
          networkCookies = msg.result?.cookies ?? [];
        } else if (msg.id === 2) {
          storageCookies = msg.result?.cookies ?? [];
        }
        if (networkCookies !== null && storageCookies !== null) {
          finalize();
        }
      } catch {
        // wait for response
      }
    });
    ws.once('error', (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function closeBrowserViaCdp(debugPort: number): Promise<void> {
  try {
    const res = await fetch(`http://127.0.0.1:${debugPort}/json/version`, {
      signal: AbortSignal.timeout(1000),
    });
    if (!res.ok) return;
    const info = (await res.json()) as { webSocketDebuggerUrl?: string };
    if (!info.webSocketDebuggerUrl) return;
    const { WebSocket: WsClient } = require('ws') as {
      WebSocket: new (url: string) => {
        once: (ev: string, fn: (...args: any[]) => void) => void;
        send: (payload: string) => void;
        close: () => void;
      };
    };
    await new Promise<void>((resolve) => {
      const ws = new WsClient(info.webSocketDebuggerUrl!);
      const t = setTimeout(() => {
        try { ws.close(); } catch {}
        resolve();
      }, 800);
      ws.once('open', () => {
        ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
        setTimeout(() => {
          clearTimeout(t);
          try { ws.close(); } catch {}
          resolve();
        }, 150);
      });
      ws.once('error', () => {
        clearTimeout(t);
        resolve();
      });
    });
  } catch {
    // Ignore CDP close errors
  }
}

async function openExternalBrowserYouTubeSignIn(browserExe: string): Promise<string> {
  const debugPort = await getFreePort();
  const profileDir = path.join(os.tmpdir(), `sonex-ytm-auth-${Date.now()}`);
  await fsp.mkdir(profileDir, { recursive: true });

  const authUrl =
    'https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&continue=https%3A%2F%2Fmusic.youtube.com%2F';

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

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let latestCookie = '';
    let confirming = false;
    let pollTimer: NodeJS.Timeout | null = null;
    let cdpReadyOnce = false;
    const launchedAt = Date.now();

    const cleanup = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      void closeBrowserViaCdp(debugPort).finally(() => {
        try {
          if (!proc.killed) proc.kill();
        } catch {
          // ignore
        }
        setTimeout(() => {
          void fsp.rm(profileDir, { recursive: true, force: true }).catch(() => {});
        }, 500);
      });
    };

    const finishSuccess = (cookie: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(cookie);
    };

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const pollCdp = async () => {
      if (settled || confirming) return;
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`, {
          signal: AbortSignal.timeout(1200),
        });
        if (!res.ok) return;
        cdpReadyOnce = true;
        const targets = (await res.json()) as Array<{
          type?: string;
          url?: string;
          webSocketDebuggerUrl?: string;
        }>;
        const ytmPage =
          targets.find(
            (t) =>
              (t.type === 'page' || t.type === 'app') &&
              isMusicYouTubeUrl(t.url) &&
              Boolean(t.webSocketDebuggerUrl)
          ) ??
          targets.find(
            (t) =>
              (t.type === 'page' || t.type === 'app') &&
              Boolean(t.url?.includes('youtube.com')) &&
              Boolean(t.webSocketDebuggerUrl)
          );
        if (!ytmPage?.webSocketDebuggerUrl) return;

        const cookie = await fetchCdpCookies(ytmPage.webSocketDebuggerUrl);
        if (hasYouTubeAuthCookies(cookie)) {
          latestCookie = cookie;
          confirming = true;
          setTimeout(() => {
            void fetchCdpCookies(ytmPage.webSocketDebuggerUrl!)
              .then((finalCookie) => {
                finishSuccess(
                  hasYouTubeAuthCookies(finalCookie) ? finalCookie : latestCookie
                );
              })
              .catch(() => {
                finishSuccess(latestCookie);
              });
          }, 1200);
        }
      } catch {
        if (!cdpReadyOnce && Date.now() - launchedAt > 9000) {
          finishError(new Error('CDP_UNAVAILABLE'));
        }
      }
    };

    pollTimer = setInterval(() => {
      void pollCdp();
    }, 900);

    proc.once('error', (err) => {
      finishError(err);
    });

    proc.once('exit', () => {
      if (settled) return;
      if (hasYouTubeAuthCookies(latestCookie)) {
        finishSuccess(latestCookie);
      } else {
        finishError(new Error('Sign-in browser closed before completing YouTube Music login.'));
      }
    });
  });
}

async function openYouTubeSignInWindow(): Promise<string> {
  const externalBrowser = findChromiumBrowser();
  if (externalBrowser) {
    try {
      return await openExternalBrowserYouTubeSignIn(externalBrowser);
    } catch (err) {
      if (!(err instanceof Error && err.message === 'CDP_UNAVAILABLE')) {
        throw err;
      }
      // Edge/browser policy blocked remote debugging; fall back seamlessly to Electron sign-in window
    }
  }

  const authSes = session.fromPartition(YTM_PARTITION);
  await authSes.clearStorageData({ storages: ['cookies'] }).catch(() => {});

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let pollTimer: NodeJS.Timeout | null = null;

    const authWin = new BrowserWindow({
      width: 960,
      height: 740,
      parent: mainWindow ?? undefined,
      title: 'Connect YouTube Music — SoneX',
      backgroundColor: '#0f0f0f',
      autoHideMenuBar: true,
      webPreferences: {
        partition: YTM_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    authWin.webContents.setUserAgent(CHROME_DESKTOP_UA);

    const finishWithCookie = async (cookie: string) => {
      if (settled) return;
      settled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (!authWin.isDestroyed()) authWin.close();
      resolve(cookie);
    };

    const checkCookies = async () => {
      if (settled || authWin.isDestroyed()) return;
      const url = authWin.webContents.getURL();
      if (!url.includes('music.youtube.com')) return;
      const cookie = await readPartitionYouTubeCookies(authSes);
      if (hasYouTubeAuthCookies(cookie)) {
        setTimeout(() => {
          void readPartitionYouTubeCookies(authSes).then((finalCookie) => {
            if (hasYouTubeAuthCookies(finalCookie)) {
              void finishWithCookie(finalCookie);
            }
          });
        }, 700);
      }
    };

    authWin.webContents.on('did-finish-load', () => {
      void checkCookies();
    });
    authWin.webContents.on('did-navigate', () => {
      void checkCookies();
    });

    pollTimer = setInterval(() => {
      void checkCookies();
    }, 1000);

    authWin.on('closed', () => {
      if (pollTimer) clearInterval(pollTimer);
      if (settled) return;
      void readPartitionYouTubeCookies(authSes)
        .then((cookie) => {
          if (hasYouTubeAuthCookies(cookie)) {
            settled = true;
            resolve(cookie);
          } else {
            settled = true;
            reject(new Error('YouTube Music sign-in was cancelled.'));
          }
        })
        .catch(() => {
          settled = true;
          reject(new Error('YouTube Music sign-in was cancelled.'));
        });
    });

    void authWin.loadURL(
      'https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&continue=https%3A%2F%2Fmusic.youtube.com%2F'
    );
  });
}

function resolveBrandAsset(filename: string): string | null {
  const candidates = [
    path.join(__dirname, '../build', filename),
    path.join(app.getAppPath(), 'build', filename),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build', filename),
  ];
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function getWindowIcon(): Electron.NativeImage {
  const order = process.platform === 'win32'
    ? ['icon.ico', 'icon.png', 'tray-icon.png']
    : ['icon.png', 'tray-icon.png', 'icon.ico'];
  for (const name of order) {
    const file = resolveBrandAsset(name);
    if (!file) continue;
    const img = nativeImage.createFromPath(file);
    if (!img.isEmpty()) return img;
  }
  return createFallbackBitmapIcon();
}

function createTrayIcon(): Electron.NativeImage {
  const order = ['tray-icon.png', 'icon.ico', 'icon.png'];
  for (const name of order) {
    const file = resolveBrandAsset(name);
    if (!file) continue;
    const img = nativeImage.createFromPath(file);
    if (!img.isEmpty()) {
      return name === 'tray-icon.png' ? img.resize({ width: 20, height: 20 }) : img;
    }
  }
  return createFallbackBitmapIcon();
}

function createFallbackBitmapIcon(): Electron.NativeImage {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inCorner = (x < 2 || x > 13) && (y < 2 || y > 13);
      if (inCorner) {
        buf[idx + 3] = 0;
        continue;
      }
      const isCenterNote = x >= 6 && x <= 9 && y >= 5 && y <= 10;
      const t = (x + y) / (size * 2);
      buf[idx] = isCenterNote ? 255 : Math.round(234 * (1 - t) + 168 * t);
      buf[idx + 1] = isCenterNote ? 255 : Math.round(179 * (1 - t) + 85 * t);
      buf[idx + 2] = isCenterNote ? 255 : Math.round(8 * (1 - t) + 247 * t);
      buf[idx + 3] = 255;
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function sendTrayCommand(cmd: 'toggle' | 'next' | 'previous'): void {
  mainWindow?.webContents.send('window:trayCommand', cmd);
}

function applyMiniPlayerMode(nextMini?: boolean): boolean {
  if (!mainWindow) return false;
  const target = nextMini ?? !isMiniMode;
  if (target === isMiniMode) return isMiniMode;

  if (target) {
    normalWasMaximized = mainWindow.isMaximized();
    normalBounds = normalWasMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    if (normalWasMaximized) {
      mainWindow.unmaximize();
    }
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(360, 196);
    mainWindow.setSize(420, 214);
    mainWindow.setAlwaysOnTop(miniAlwaysOnTop, 'floating');
    mainWindow.setResizable(false);
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(820, 560);
    mainWindow.setBounds(normalBounds);
    if (normalWasMaximized) {
      mainWindow.maximize();
    }
  }
  isMiniMode = target;
  mainWindow.webContents.send('window:miniPlayerChange', isMiniMode);
  return isMiniMode;
}

function setupTray(): void {
  if (tray) return;
  tray = new Tray(createTrayIcon());
  tray.setToolTip('SoneX');

  const showWindow = () => {
    if (!mainWindow) return;
    mainWindow.show();
    mainWindow.focus();
  };

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show SoneX', click: showWindow },
    { type: 'separator' },
    { label: 'Play / Pause', click: () => sendTrayCommand('toggle') },
    { label: 'Next Track', click: () => sendTrayCommand('next') },
    { label: 'Previous Track', click: () => sendTrayCommand('previous') },
    { type: 'separator' },
    {
      label: 'Toggle Mini-Player',
      click: () => {
        showWindow();
        applyMiniPlayerMode();
      },
    },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', showWindow);
}

async function startStreamProxy(): Promise<number> {
  if (streamServer && streamPort > 0) return streamPort;

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (reqUrl.pathname.startsWith('/stream/')) {
      const videoId = decodeURIComponent(reqUrl.pathname.slice('/stream/'.length));
      const servedLocal = await offlineStore.serveLocalAudio(videoId, req, res);
      if (!servedLocal) {
        await handleAudioStreamProxy(ytm, videoId, req, res);
      }
      return;
    }
    if (reqUrl.pathname.startsWith('/thumb/')) {
      const videoId = decodeURIComponent(reqUrl.pathname.slice('/thumb/'.length));
      const served = await offlineStore.serveLocalThumb(videoId, res);
      if (!served) {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    if (reqUrl.pathname.startsWith('/local-stream/')) {
      const trackId = decodeURIComponent(reqUrl.pathname.slice('/local-stream/'.length));
      const served = await localLibrary.serveLocalAudio(trackId, req, res);
      if (!served) {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    if (reqUrl.pathname.startsWith('/local-art/')) {
      const trackId = decodeURIComponent(reqUrl.pathname.slice('/local-art/'.length));
      const served = await localLibrary.serveLocalArt(trackId, res);
      if (!served) {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        streamPort = addr.port;
      }
      resolve();
    });
  });

  streamServer = server;
  return streamPort;
}

const RENDERER_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

async function startRendererServer(): Promise<string> {
  if (rendererOrigin && rendererServer) return rendererOrigin;

  const distRoot = path.resolve(__dirname, '../dist');
  const indexHtmlPath = path.join(distRoot, 'index.html');

  const createStaticServer = () =>
    http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url ?? '/', 'http://localhost');
        let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
        if (!relPath) relPath = 'index.html';

        let targetPath = path.resolve(distRoot, relPath);
        if (!targetPath.startsWith(distRoot)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        let buf: Buffer;
        try {
          buf = await fsp.readFile(targetPath);
        } catch {
          targetPath = indexHtmlPath;
          buf = await fsp.readFile(indexHtmlPath);
        }

        const ext = path.extname(targetPath).toLowerCase();
        const contentType = RENDERER_MIME_TYPES[ext] ?? 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000',
        });
        res.end(buf);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });

  const preferredPorts = [54123, 54124, 54125, 0];
  for (const port of preferredPorts) {
    const candidate = createStaticServer();
    try {
      const boundPort = await new Promise<number>((resolve, reject) => {
        candidate.once('error', reject);
        candidate.listen(port, 'localhost', () => {
          candidate.removeListener('error', reject);
          const addr = candidate.address();
          resolve(addr && typeof addr === 'object' ? addr.port : port);
        });
      });
      rendererServer = candidate;
      rendererOrigin = `http://localhost:${boundPort}`;
      return rendererOrigin;
    } catch {
      candidate.close();
    }
  }

  throw new Error('Failed to start local SoneX renderer server.');
}

function registerIpcHandlers(): void {
  ipcMain.handle('ytm:home', () => ytm.getHomeFeed());
  ipcMain.handle('ytm:search', (_evt, query: string, source?: SearchSource) =>
    ytm.search(query, source)
  );
  ipcMain.handle('ytm:trendingSearches', () => ytm.getTrendingSearches());
  ipcMain.handle('ytm:searchSuggestions', (_evt, query: string) =>
    ytm.getSearchSuggestions(query)
  );
  ipcMain.handle('ytm:playlist', (_evt, playlistId: string) =>
    ytm.getPlaylist(playlistId)
  );
  ipcMain.handle('ytm:artist', (_evt, artistId: string) =>
    ytm.getArtist(artistId)
  );
  ipcMain.handle('ytm:album', (_evt, albumId: string) =>
    ytm.getAlbum(albumId)
  );
  ipcMain.handle('ytm:resolvePlaylistUrl', (_evt, url: string) =>
    ytm.resolvePlaylistUrl(url)
  );
  ipcMain.handle(
    'ytm:translateLyrics',
    (_evt, lines: string[], targetLang: string, romanize?: boolean) =>
      ytm.translateLyrics(lines, targetLang, Boolean(romanize))
  );
  ipcMain.handle('ytm:upNext', (_evt, videoId: string) => ytm.getUpNext(videoId));
  ipcMain.handle(
    'ytm:lyrics',
    (_evt, videoId: string, title?: string, artist?: string) =>
      ytm.getLyrics(videoId, title, artist)
  );
  ipcMain.handle('ytm:streamUrl', async (_evt, videoId: string) => {
    const port = await startStreamProxy();
    if (videoId.startsWith('local_')) {
      return `http://127.0.0.1:${port}/local-stream/${encodeURIComponent(videoId)}`;
    }
    if (!(await offlineStore.hasAudio(videoId))) {
      await ytm.resolveStream(videoId);
    }
    return `http://127.0.0.1:${port}/stream/${encodeURIComponent(videoId)}`;
  });

  ipcMain.handle('ytm:listDownloads', async () => {
    const port = await startStreamProxy();
    const list = await offlineStore.listDownloads();
    return list.map((item) => ({
      ...item,
      localThumbnailUrl: `http://127.0.0.1:${port}/thumb/${encodeURIComponent(item.id)}`,
    }));
  });

  ipcMain.handle('ytm:downloadTrack', async (_evt, track: Track) => {
    const port = await startStreamProxy();
    const saved = await offlineStore.downloadTrack(ytm, track, (progress) => {
      mainWindow?.webContents.send('ytm:downloadProgress', progress);
    });
    return {
      ...saved,
      localThumbnailUrl: `http://127.0.0.1:${port}/thumb/${encodeURIComponent(saved.id)}`,
    };
  });

  ipcMain.handle(
    'ytm:downloadTrackWithFormat',
    async (
      _evt,
      track: Track,
      format: DownloadFormat,
      quality: DownloadQuality
    ) => {
      const port = await startStreamProxy();
      const saved = await offlineStore.downloadTrack(
        ytm,
        track,
        (progress) => {
          mainWindow?.webContents.send('ytm:downloadProgress', progress);
        },
        format,
        quality
      );
      return {
        ...saved,
        localThumbnailUrl: `http://127.0.0.1:${port}/thumb/${encodeURIComponent(saved.id)}`,
      };
    }
  );

  ipcMain.handle('ytm:exportTrackWithEffects', async (_evt, req: ExportAudioRequest) => {
    const safeName = sanitizeFilename(`${req.track.title} - ${req.track.artist} (FX)`, req.track.id);
    const saveRes = await dialog.showSaveDialog(mainWindow!, {
      title: 'Export Audio With Effects',
      defaultPath: path.join(offlineStore.getDownloadsDir(), `${safeName}.${req.format}`),
      filters: [{ name: req.format.toUpperCase(), extensions: [req.format] }],
    });
    if (saveRes.canceled || !saveRes.filePath) {
      return null;
    }

    let sourcePath =
      req.track.source === 'local'
        ? await localLibrary.getFilePath(req.track.id)
        : await offlineStore.getFilePath(req.track.id);
    let tempDownloaded: string | null = null;

    try {
      ytm.spotify.registerTrackMeta(req.track);
      if (!sourcePath) {
        tempDownloaded = path.join(os.tmpdir(), `sonex-src-${req.track.id}-${Date.now()}.wav`);
        await downloadTrackWithFormat(ytm, req.track, tempDownloaded, {
          format: 'wav',
          quality: 'best',
        });
        sourcePath = tempDownloaded;
      }

      await exportAudioWithEffects(sourcePath, saveRes.filePath, {
        track: req.track,
        format: req.format,
        quality: req.quality,
        startSeconds: req.startSeconds,
        endSeconds: req.endSeconds,
        audioSettings: req.audioSettings,
      });

      return { filePath: saveRes.filePath };
    } finally {
      if (tempDownloaded) {
        await fsp.unlink(tempDownloaded).catch(() => undefined);
      }
    }
  });

  ipcMain.handle('ytm:removeDownload', (_evt, videoId: string) =>
    offlineStore.removeDownload(videoId)
  );

  ipcMain.handle('ytm:openDownloadsFolder', async () => {
    await shell.openPath(offlineStore.getDownloadsDir());
  });

  ipcMain.handle('local:getLibrary', async () => {
    const port = await startStreamProxy();
    return localLibrary.getState(`http://127.0.0.1:${port}`);
  });

  ipcMain.handle('local:pickAndScanFolder', async () => {
    const port = await startStreamProxy();
    const base = `http://127.0.0.1:${port}`;
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory'],
      title: 'Select Music Folder',
    });
    if (result.canceled || result.filePaths.length === 0) {
      return localLibrary.getState(base);
    }
    return localLibrary.addAndScanFolder(result.filePaths[0], base);
  });

  ipcMain.handle('local:rescan', async () => {
    const port = await startStreamProxy();
    return localLibrary.rescanAll(`http://127.0.0.1:${port}`);
  });

  ipcMain.handle('local:removeFolder', async (_evt, folderPath: string) => {
    const port = await startStreamProxy();
    return localLibrary.removeFolder(folderPath, `http://127.0.0.1:${port}`);
  });

  ipcMain.handle('local:editTags', async (_evt, input: LocalTagEditInput) => {
    const port = await startStreamProxy();
    return localLibrary.editTrackTags(input, `http://127.0.0.1:${port}`);
  });

  ipcMain.handle('local:pickImageFile', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      title: 'Choose Cover Image',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });

  ipcMain.handle('phone:getStatus', () => phoneRemote.getStatus());
  ipcMain.handle('phone:setEnabled', async (_evt, enabled: boolean) => {
    if (enabled) {
      return phoneRemote.start();
    }
    return phoneRemote.stop();
  });
  ipcMain.on('phone:syncState', (_evt, payload: PhoneRemoteStatePayload) => {
    phoneRemote?.updateState(payload);
  });

  ipcMain.handle('window:toggleMiniPlayer', (_evt, mini?: boolean) =>
    applyMiniPlayerMode(mini)
  );
  ipcMain.handle('window:setMiniExpanded', (_evt, expanded: boolean) => {
    if (!mainWindow || !isMiniMode) return;
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(360, 196);
    mainWindow.setSize(420, expanded ? 444 : 214, true);
    mainWindow.setResizable(false);
  });
  ipcMain.handle('window:setMiniAlwaysOnTop', (_evt, onTop: boolean) => {
    miniAlwaysOnTop = Boolean(onTop);
    if (mainWindow && isMiniMode) {
      mainWindow.setAlwaysOnTop(miniAlwaysOnTop, 'floating');
    }
    return miniAlwaysOnTop;
  });
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    return mainWindow.isMaximized();
  });
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('ytm:connectStatus', () => ytmConnectionStatus);

  ipcMain.handle('ytm:connectWindow', async () => {
    const cookie = await openYouTubeSignInWindow();
    return persistCookieAndSync(cookie, 'browser');
  });

  ipcMain.handle('ytm:importCookies', async () => {
    const picked = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select cookies.txt or Cookie JSON',
      properties: ['openFile'],
      filters: [{ name: 'Cookies Files', extensions: ['txt', 'json'] }],
    });
    if (picked.canceled || picked.filePaths.length === 0) return null;
    const raw = await fsp.readFile(picked.filePaths[0], 'utf8');
    const cookieHeader = parseCookiesInput(raw);
    return persistCookieAndSync(cookieHeader, 'cookies_txt');
  });

  ipcMain.handle('ytm:syncAccount', async () => {
    if (!ytm.hasCookie()) {
      throw new Error('YouTube Music is not connected yet.');
    }
    const sync = await ytm.getAccountLibrarySync();
    const status: YouTubeMusicConnectionStatus = {
      ...ytmConnectionStatus,
      connected: true,
      accountName: sync.accountName ?? ytmConnectionStatus.accountName ?? 'YouTube Music User',
      accountHandle: sync.accountHandle ?? ytmConnectionStatus.accountHandle,
      avatarUrl: sync.avatarUrl ?? ytmConnectionStatus.avatarUrl,
      likedCount: sync.likedTracks.length,
      playlistCount: sync.playlists.length,
      lastSyncedAt: Date.now(),
    };
    ytmConnectionStatus = status;
    try {
      const existingRaw = await fsp.readFile(getYtmSessionFilePath(), 'utf8');
      const existing = JSON.parse(existingRaw) as StoredYouTubeSession;
      existing.status = status;
      await fsp.writeFile(getYtmSessionFilePath(), JSON.stringify(existing, null, 2), 'utf8');
    } catch {
      // Non-fatal metadata update failure
    }
    return {
      status,
      likedTracks: sync.likedTracks,
      playlists: sync.playlists,
    } satisfies YouTubeMusicSyncResult;
  });

  ipcMain.handle('ytm:disconnectAccount', async () => {
    ytm.setCookie('');
    ytmConnectionStatus = { connected: false };
    await fsp.unlink(getYtmSessionFilePath()).catch(() => {});
    const authSes = session.fromPartition(YTM_PARTITION);
    await authSes.clearStorageData({ storages: ['cookies'] }).catch(() => {});
    return ytmConnectionStatus;
  });

  ipcMain.handle('ytm:reportPlayback', (_evt, videoId: string) =>
    ytm.reportPlayback(videoId)
  );

  ipcMain.handle('sp:connectStatus', () => ytm.spotify.getStatus());

  ipcMain.handle('sp:connectWindow', async () => {
    const debugPort = await getFreePort();
    const creds = await openSpotifySignInWindow(findChromiumBrowser(), debugPort, mainWindow);
    ytm.spotify.setBrowserSession(creds);
    const synced = await ytm.spotify.syncLibrary();
    await saveSpotifySession(ytm);
    return synced;
  });

  ipcMain.handle('sp:connectCredentials', async (_evt, clientId: string, clientSecret: string) => {
    const status = await ytm.spotify.setClientCredentials(clientId, clientSecret);
    await saveSpotifySession(ytm);
    return status;
  });

  ipcMain.handle('sp:syncAccount', async () => {
    const synced = await ytm.spotify.syncLibrary();
    await saveSpotifySession(ytm);
    return synced;
  });

  ipcMain.handle('sp:disconnectAccount', async () => {
    await clearSavedSpotifySession(ytm);
    return ytm.spotify.getStatus();
  });

  ipcMain.handle('ytm:importTakeout', async (): Promise<TakeoutImportResult | null> => {
    const picked = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select Google Takeout watch-history.json',
      properties: ['openFile'],
      filters: [{ name: 'Google Takeout JSON', extensions: ['json'] }],
    });
    if (picked.canceled || picked.filePaths.length === 0) return null;

    const raw = await fsp.readFile(picked.filePaths[0], 'utf8');
    const items = JSON.parse(raw) as Array<{
      header?: string;
      title?: string;
      titleUrl?: string;
      time?: string;
      subtitles?: Array<{ name?: string }>;
    }>;

    if (!Array.isArray(items)) {
      throw new Error('Expected a JSON array from Google Takeout watch-history.json.');
    }

    const musicOnly = items.filter(
      (entry) =>
        entry?.header?.toLowerCase().includes('youtube music') ||
        entry?.titleUrl?.includes('music.youtube.com')
    );
    const sourceItems = musicOnly.length > 0 ? musicOnly : items;

    const entries: Array<{ track: Track; playedAt: number }> = [];
    let skippedCount = 0;

    for (const entry of sourceItems.slice(0, 3000)) {
      const titleUrl = entry?.titleUrl || '';
      const match = /[?&]v=([a-zA-Z0-9_-]{6,})/.exec(titleUrl);
      if (!match?.[1]) {
        skippedCount += 1;
        continue;
      }
      const videoId = match[1];
      const rawTitle = (entry.title || '').replace(/^(?:Watched|Listened to)\s+/i, '').trim();
      if (!rawTitle) {
        skippedCount += 1;
        continue;
      }
      const artist =
        entry.subtitles?.[0]?.name?.replace(/\s*-\s*Topic$/i, '').trim() || 'YouTube Music';
      const playedAt = entry.time ? Date.parse(entry.time) || Date.now() : Date.now();
      entries.push({
        track: {
          id: videoId,
          title: rawTitle,
          artist,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          source: musicOnly.length > 0 ? 'ytmusic' : 'youtube',
        },
        playedAt,
      });
    }

    return {
      importedCount: entries.length,
      skippedCount,
      entries,
    };
  });

  ipcMain.handle('app:getVersion', () => app.getVersion());

  ipcMain.handle('app:openExternal', async (_evt, rawUrl: string) => {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Only HTTP/HTTPS links are supported.');
    }
    await shell.openExternal(parsed.toString());
  });

  ipcMain.handle('updater:fetchManifest', async (_evt, manifestUrl: string): Promise<ReleaseManifest | null> => {
    const parsed = new URL(manifestUrl);
    if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      throw new Error('Update manifest URL must use HTTPS.');
    }
    const res = await fetch(parsed.toString(), { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    if (!data || typeof data.latestVersion !== 'string' || typeof data.downloadUrl !== 'string') {
      return null;
    }
    return {
      latestVersion: data.latestVersion.trim(),
      minSupportedVersion:
        typeof data.minSupportedVersion === 'string' ? data.minSupportedVersion.trim() : undefined,
      forceUpdate: Boolean(data.forceUpdate),
      channel: data.channel === 'stable' ? 'stable' : 'beta',
      releaseNotes: typeof data.releaseNotes === 'string' ? data.releaseNotes.trim() : undefined,
      downloadUrl: data.downloadUrl.trim(),
      publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt.trim() : undefined,
    };
  });

  ipcMain.handle('updater:downloadAndInstall', async (_evt, downloadUrl: string) => {
    const parsed = new URL(downloadUrl);
    if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      throw new Error('Update installer URL must use HTTPS.');
    }

    const sendProgress = (payload: UpdateDownloadProgress) => {
      mainWindow?.webContents.send('updater:downloadProgress', payload);
    };

    try {
      const response = await fetch(parsed.toString(), { redirect: 'follow' });
      if (!response.ok || !response.body) {
        throw new Error(`Download failed with HTTP ${response.status}`);
      }

      const totalBytes = Number(response.headers.get('content-length') || 0);
      const rawName = path.basename(parsed.pathname) || `SoneX-Update-${Date.now()}.exe`;
      const safeName = sanitizeFilename(rawName.endsWith('.exe') ? rawName : `${rawName}.exe`);
      const destPath = path.join(app.getPath('temp'), safeName);

      const writer = createWriteStream(destPath);
      const reader = response.body.getReader();
      let transferredBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          transferredBytes += value.byteLength;
          if (!writer.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => writer.once('drain', resolve));
          }
          const percent = totalBytes > 0 ? Math.min(99, Math.round((transferredBytes / totalBytes) * 100)) : 50;
          sendProgress({
            percent,
            transferredBytes,
            totalBytes,
            status: 'downloading',
          });
        }
      }

      await new Promise<void>((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
        writer.end();
      });

      const stat = await fsp.stat(destPath);
      if (stat.size < 1024 * 512) {
        throw new Error('Downloaded installer file looks incomplete or invalid.');
      }

      sendProgress({
        percent: 100,
        transferredBytes: stat.size,
        totalBytes: totalBytes || stat.size,
        status: 'installing',
      });

      const child = spawn(destPath, [], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();

      isQuitting = true;
      setTimeout(() => app.quit(), 450);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update download failed.';
      sendProgress({
        percent: 0,
        transferredBytes: 0,
        totalBytes: 0,
        status: 'error',
        error: message,
      });
      throw err instanceof Error ? err : new Error(message);
    }
  });
}

async function createWindow(): Promise<void> {
  await startStreamProxy();

  mainWindow = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 820,
    minHeight: 560,
    frame: false,
    backgroundColor: '#06080e',
    autoHideMenuBar: true,
    icon: getWindowIcon(),
    title: 'SoneX',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', false);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'accounts.google.com' ||
        host === 'appleid.apple.com' ||
        host.endsWith('.firebaseapp.com') ||
        host.endsWith('.web.app') ||
        host === '127.0.0.1' ||
        host === 'localhost'
      ) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            parent: mainWindow ?? undefined,
          },
        };
      }
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        void shell.openExternal(url);
      }
    } catch {
      // Ignore malformed popup URLs
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-create-window', (childWin, details) => {
    try {
      const parsed = new URL(details.url);
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'accounts.google.com' ||
        host === 'appleid.apple.com' ||
        host.endsWith('.firebaseapp.com') ||
        host.endsWith('.web.app')
      ) {
        childWin.webContents.setUserAgent(CHROME_DESKTOP_UA);
      }
    } catch {
      // Ignore invalid popup URL
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && tray && app.isPackaged) {
      event.preventDefault();
      mainWindow?.hide();
    } else {
      isQuitting = true;
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else if (!app.isPackaged) {
    try {
      await mainWindow.loadURL('http://127.0.0.1:5173');
    } catch {
      const originUrl = await startRendererServer();
      await mainWindow.loadURL(originUrl);
    }
  } else {
    const originUrl = await startRendererServer();
    await mainWindow.loadURL(originUrl);
  }
}

function ensureLocalPlatformFallback(): void {
  if (embeddedPlatformServer || process.env.VITE_PLATFORM_API_URL) return;
  const server = createPlatformHttpServer({
    dataDir: path.join(app.getPath('userData'), 'platform-data'),
    ytm,
  });
  server.on('error', () => {
    // Port 3456 already in use by external @player/server; use it transparently
    embeddedPlatformServer = null;
  });
  server.listen(3456, '127.0.0.1', () => {
    embeddedPlatformServer = server;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    ytm = new YtmService({
      cacheDir: path.join(app.getPath('userData'), 'ytm-cache'),
      spotify: {
        platformApiUrl: process.env.SONEX_PLATFORM_API_URL || process.env.VITE_PLATFORM_API_URL,
      },
    });
    await loadSavedYouTubeSession();
    await loadSavedSpotifySession(ytm);
    offlineStore = new OfflineDiskStore(
      path.join(app.getPath('userData'), 'offline-audio'),
      path.join(app.getPath('music'), 'SoneX')
    );
    localLibrary = new LocalLibraryStore(
      path.join(app.getPath('userData'), 'local-library')
    );
    phoneRemote = new PhoneRemoteService((cmd) => {
      mainWindow?.webContents.send('window:remoteCommand', cmd);
    });

    ensureLocalPlatformFallback();
    registerIpcHandlers();
    await createWindow();
    setupTray();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createWindow();
      } else {
        mainWindow?.show();
      }
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  tray?.destroy();
  tray = null;
  phoneRemote?.stop();
  streamServer?.close();
  rendererServer?.close();
  embeddedPlatformServer?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (isQuitting || !app.isPackaged)) {
    app.quit();
  }
});
