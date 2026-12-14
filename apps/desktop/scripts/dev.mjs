import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');

const devHost = '127.0.0.1';
const devPort = Number(process.env.SONEX_DEV_PORT || process.env.HIDARA_DEV_PORT || '5173');
const devUrl = `http://${devHost}:${devPort}`;

function isPortOpen(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      resolve(false);
    });
  });
}

function waitForHttp(url, timeoutMs, isViteAlive) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (!isViteAlive()) {
        reject(new Error('Vite dev server exited before becoming ready.'));
        return;
      }
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() >= deadline) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }
        setTimeout(attempt, 250);
      });
      req.setTimeout(1500, () => req.destroy());
    };
    attempt();
  });
}

function killProcessTree(proc) {
  if (!proc || proc.killed || !proc.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
  } else {
    proc.kill('SIGTERM');
  }
}

async function run() {
  if (await isPortOpen(devHost, devPort)) {
    console.error(
      `[dev] Port ${devPort} is already in use. Close the existing SoneX / Vite instance first and retry.`
    );
    process.exit(1);
  }

  const viteEntry = path.join(desktopDir, 'node_modules', 'vite', 'bin', 'vite.js');
  const electronBinary = require('electron');

  let viteExited = false;
  const viteProc = spawn(
    process.execPath,
    [viteEntry, '--host', devHost, '--port', String(devPort), '--strictPort'],
    {
      cwd: desktopDir,
      stdio: 'inherit',
    }
  );

  viteProc.on('exit', (code) => {
    viteExited = true;
    if (!shuttingDown && code && code !== 0) {
      console.error(`[dev] Vite exited unexpectedly with code ${code}.`);
      cleanup(code);
    }
  });

  let electronProc = null;
  let shuttingDown = false;

  const cleanup = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    killProcessTree(electronProc);
    killProcessTree(viteProc);
    process.exit(exitCode);
  };

  process.on('SIGINT', () => cleanup(0));
  process.on('SIGTERM', () => cleanup(0));

  try {
    await waitForHttp(devUrl, 30000, () => !viteExited);

    const buildRes = spawnSync('pnpm build:main', {
      cwd: desktopDir,
      stdio: 'inherit',
      shell: true,
    });
    if (buildRes.status !== 0) {
      cleanup(buildRes.status ?? 1);
      return;
    }

    const electronEnv = { ...process.env };
    // VS Code / Electron IDE terminals can leak ELECTRON_RUN_AS_NODE=1, which breaks Electron's main runtime.
    delete electronEnv.ELECTRON_RUN_AS_NODE;
    electronEnv.VITE_DEV_SERVER_URL = devUrl;

    electronProc = spawn(electronBinary, ['.'], {
      cwd: desktopDir,
      stdio: 'inherit',
      env: electronEnv,
    });

    electronProc.on('error', (err) => {
      console.error('[dev] Failed to launch Electron:', err);
      cleanup(1);
    });

    electronProc.on('exit', (code, signal) => {
      if (shuttingDown) return;
      if (signal) {
        cleanup(1);
        return;
      }
      cleanup(code ?? 0);
    });
  } catch (err) {
    console.error('[dev]', err instanceof Error ? err.message : err);
    cleanup(1);
  }
}

void run();
