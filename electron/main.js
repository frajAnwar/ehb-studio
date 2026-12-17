'use strict';

const path = require('path');
const http = require('http');
const https = require('https');
const { app, BrowserWindow, Tray, Menu, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const { createBroadcastServer } = require('../server');
const { installObsCollection, getObsSetupStatus } = require('../obs-setup');

const SERVER_PORT = 3850;
const GITHUB_OWNER = 'frajAnwar';
const GITHUB_REPO = 'ehb-studio';
const ROOT_DIR = path.join(__dirname, '..');
const ICON_CANDIDATES = [
  path.join(ROOT_DIR.replace('app.asar', 'app.asar.unpacked'), 'build', 'icon.ico'),
  path.join(ROOT_DIR, 'build', 'icon.ico')
];
const ICON_PATH = ICON_CANDIDATES.find((p) => {
  try { return require('fs').existsSync(p); } catch { return false; }
}) || ICON_CANDIDATES[1];
const PRELOAD_PATH = path.join(__dirname, 'preload.js');

const singleLock = app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
  process.exit(0);
}

let splashWin = null;
let mainWin = null;
let tray = null;
let broadcast = null;
let isQuitting = false;
let updateState = {
  phase: 'idle',
  version: app.getVersion(),
  latestVersion: null,
  progress: null,
  message: 'Ready'
};

function getAppPaths() {
  if (app.isPackaged) {
    const userData = app.getPath('userData');
    return {
      publicDir: path.join(ROOT_DIR, 'public'),
      dataDir: path.join(userData, 'data'),
      obsAssetsDir: path.join(userData, 'obs-assets'),
      bundledStingerPath: path.join(process.resourcesPath, 'obs-assets', 'ehbkr-stinger.webm')
    };
  }
  return {
    publicDir: path.join(ROOT_DIR, 'public'),
    dataDir: path.join(ROOT_DIR, 'data'),
    obsAssetsDir: path.join(ROOT_DIR, 'obs-assets'),
    bundledStingerPath: path.join(ROOT_DIR, 'obs-assets', 'ehbkr-stinger.webm')
  };
}

function sendSplash(status, detail = '', progress = null) {
  if (splashWin && !splashWin.isDestroyed()) {
    splashWin.webContents.send('splash:status', {
      version: app.getVersion(),
      status,
      detail,
      progress
    });
  }
}

function emitUpdateState(patch) {
  updateState = { ...updateState, ...patch };
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('app:update-state', updateState);
  }
}

function createSplashWindow() {
  splashWin = new BrowserWindow({
    width: 520,
    height: 340,
    frame: false,
    resizable: false,
    movable: true,
    center: true,
    backgroundColor: '#0d0914',
    icon: ICON_PATH,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  splashWin.loadFile(path.join(__dirname, 'splash.html'));
  splashWin.once('ready-to-show', () => {
    if (splashWin && !splashWin.isDestroyed()) splashWin.show();
    sendSplash('STARTING STUDIO...', `${GITHUB_OWNER}/${GITHUB_REPO}`);
  });
}

function createMainWindow() {
  if (mainWin && !mainWin.isDestroyed()) {
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
    return mainWin;
  }

  mainWin = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0d0914',
    icon: ICON_PATH,
    show: false,
    autoHideMenuBar: true,
    title: `EHB.KR Studio v${app.getVersion()}`,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWin.loadURL(`http://127.0.0.1:${SERVER_PORT}/`);
  mainWin.once('ready-to-show', () => {
    if (splashWin && !splashWin.isDestroyed()) {
      splashWin.close();
      splashWin = null;
    }
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.show();
      mainWin.focus();
      emitUpdateState({});
    }
  });

  mainWin.on('closed', () => {
    mainWin = null;
  });

  return mainWin;
}

function createTray() {
  if (tray) return;
  try {
    tray = new Tray(ICON_PATH);
    tray.setToolTip(`EHB.KR Studio v${app.getVersion()}`);
    const menu = Menu.buildFromTemplate([
      { label: 'Open Control Panel', click: () => createMainWindow() },
      { label: 'Open in Browser', click: () => shell.openExternal(`http://localhost:${SERVER_PORT}/`) },
      { type: 'separator' },
      {
        label: 'Run OBS Auto-Setup',
        click: () => {
          const paths = getAppPaths();
          installObsCollection({
            port: SERVER_PORT,
            dataDir: paths.dataDir,
            stingerPath: path.join(paths.obsAssetsDir, 'ehbkr-stinger.webm')
          });
          if (mainWin && !mainWin.isDestroyed()) mainWin.reload();
        }
      },
      {
        label: 'Check GitHub Updates',
        click: () => triggerManualUpdateCheck()
      },
      { type: 'separator' },
      {
        label: 'Quit EHB.KR Studio',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => createMainWindow());
  } catch (err) {
    console.warn('[tray] init skipped:', err.message);
  }
}

function isLocalServerAlive() {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${SERVER_PORT}/api/info`, { timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureBroadcastServer() {
  const paths = getAppPaths();
  broadcast = createBroadcastServer({
    port: SERVER_PORT,
    publicDir: paths.publicDir,
    dataDir: paths.dataDir,
    obsAssetsDir: paths.obsAssetsDir,
    bundledStingerPath: paths.bundledStingerPath
  });
  try {
    await broadcast.start();
  } catch (err) {
    if (err && err.code === 'EADDRINUSE' && (await isLocalServerAlive())) {
      console.log(`[electron] reusing active studio server on port ${SERVER_PORT}`);
      broadcast = null;
      return;
    }
    throw err;
  }
}

function fetchLatestGitHubTag(timeoutMs = 3000) {
  return new Promise((resolve) => {
    const req = https.get(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
      {
        headers: {
          'User-Agent': `EHB.KR-Studio/${app.getVersion()}`,
          Accept: 'application/vnd.github+json'
        },
        timeout: timeoutMs
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          if (res.statusCode !== 200) return resolve({ ok: false, status: res.statusCode });
          try {
            const parsed = JSON.parse(raw);
            resolve({ ok: true, tag: parsed.tag_name || '', url: parsed.html_url || '' });
          } catch {
            resolve({ ok: false, status: 0 });
          }
        });
      }
    );
    req.on('error', () => resolve({ ok: false, status: 0 }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, status: 0 });
    });
  });
}

let updaterConfigured = false;
let startupUpdateResolver = null;
let downloadStarted = false;

function configureAutoUpdater() {
  if (updaterConfigured) return;
  updaterConfigured = true;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    emitUpdateState({ phase: 'checking', message: 'Checking GitHub Releases...' });
    sendSplash('CHECKING GITHUB UPDATES...', `${GITHUB_OWNER}/${GITHUB_REPO}`, 35);
  });

  autoUpdater.on('update-available', (info) => {
    downloadStarted = true;
    const ver = (info && info.version) || 'new';
    emitUpdateState({ phase: 'downloading', latestVersion: ver, progress: 0, message: `Downloading v${ver}...` });
    sendSplash(`DOWNLOADING UPDATE v${ver}...`, 'Fetching release from GitHub', 10);
  });

  autoUpdater.on('download-progress', (prog) => {
    const pct = Math.round((prog && prog.percent) || 0);
    emitUpdateState({ phase: 'downloading', progress: pct, message: `Downloading update (${pct}%)...` });
    sendSplash(`DOWNLOADING UPDATE (${pct}%)`, 'GitHub Release package', pct);
  });

  autoUpdater.on('update-not-available', (info) => {
    const ver = (info && info.version) || app.getVersion();
    emitUpdateState({ phase: 'up-to-date', latestVersion: ver, progress: 100, message: `Up to date (v${app.getVersion()})` });
    sendSplash('UP TO DATE', `Version ${app.getVersion()}`, 85);
    if (startupUpdateResolver) startupUpdateResolver(false);
  });

  autoUpdater.on('error', (err) => {
    emitUpdateState({ phase: 'error', message: `Update check skipped: ${(err && err.message) || 'network'}` });
    sendSplash('LAUNCHING STUDIO...', 'Skipping GitHub update check', 85);
    if (startupUpdateResolver) startupUpdateResolver(false);
  });

  autoUpdater.on('update-downloaded', (info) => {
    const ver = (info && info.version) || 'latest';
    emitUpdateState({ phase: 'downloaded', latestVersion: ver, progress: 100, message: `v${ver} ready — restarting...` });
    sendSplash(`INSTALLING UPDATE v${ver}...`, 'Restarting EHB.KR Studio', 100);
    if (splashWin && !splashWin.isDestroyed()) {
      setTimeout(() => {
        autoUpdater.quitAndInstall(false, true);
        if (startupUpdateResolver) startupUpdateResolver(true);
      }, 900);
    }
  });
}

async function runStartupUpdaterCheck() {
  if (!app.isPackaged) {
    sendSplash('CHECKING GITHUB RELEASES...', `${GITHUB_OWNER}/${GITHUB_REPO}`, 45);
    const gh = await fetchLatestGitHubTag(2500);
    if (gh.ok && gh.tag) {
      emitUpdateState({ phase: 'up-to-date', latestVersion: gh.tag.replace(/^v/i, ''), message: `Latest on GitHub: ${gh.tag}` });
      sendSplash('GITHUB CONNECTED', `Latest ${gh.tag} — dev mode`, 75);
    } else {
      emitUpdateState({ phase: 'dev', message: `Dev build v${app.getVersion()}` });
      sendSplash('STARTING IN DEV MODE...', 'Skipped installer self-update', 75);
    }
    return { installedRestart: false };
  }

  configureAutoUpdater();

  return new Promise((resolve) => {
    let finished = false;
    downloadStarted = false;

    const finish = (installedRestart = false) => {
      if (finished) return;
      finished = true;
      startupUpdateResolver = null;
      clearTimeout(guardTimer);
      resolve({ installedRestart });
    };

    startupUpdateResolver = finish;

    const guardTimer = setTimeout(() => {
      if (!downloadStarted) {
        emitUpdateState({ phase: 'offline', message: 'Update check timed out — launching studio' });
        sendSplash('LAUNCHING STUDIO...', 'Offline or slow network — continuing', 85);
        finish(false);
      }
    }, 6500);

    try {
      autoUpdater.checkForUpdates().catch((err) => {
        emitUpdateState({ phase: 'error', message: `Update check skipped: ${err.message}` });
        finish(false);
      });
    } catch (err) {
      emitUpdateState({ phase: 'error', message: `Update check skipped: ${err.message}` });
      finish(false);
    }
  });
}

async function triggerManualUpdateCheck() {
  if (!app.isPackaged) {
    const gh = await fetchLatestGitHubTag(4000);
    const msg = gh.ok && gh.tag
      ? `Running dev v${app.getVersion()} (GitHub latest: ${gh.tag})`
      : `Dev mode v${app.getVersion()} (auto-update runs in installed .exe)`;
    emitUpdateState({ phase: 'dev', latestVersion: gh.ok ? gh.tag.replace(/^v/i, '') : null, message: msg });
    return { ok: true, packaged: false, ...updateState };
  }
  try {
    emitUpdateState({ phase: 'checking', message: 'Checking GitHub Releases...' });
    const res = await autoUpdater.checkForUpdates();
    const latest = res && res.updateInfo ? res.updateInfo.version : app.getVersion();
    return { ok: true, packaged: true, latestVersion: latest, ...updateState };
  } catch (err) {
    emitUpdateState({ phase: 'error', message: `Update check failed: ${err.message}` });
    return { ok: false, error: err.message, ...updateState };
  }
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    repo: `${GITHUB_OWNER}/${GITHUB_REPO}`,
    port: SERVER_PORT,
    updateState
  }));

  ipcMain.handle('app:check-updates', () => triggerManualUpdateCheck());

  ipcMain.handle('app:install-update', () => {
    if (app.isPackaged && updateState.phase === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
      return { ok: true };
    }
    return { ok: false, reason: 'No downloaded update ready' };
  });

  ipcMain.handle('obs:status', () => {
    const paths = getAppPaths();
    return getObsSetupStatus({
      dataDir: paths.dataDir,
      stingerPath: path.join(paths.obsAssetsDir, 'ehbkr-stinger.webm')
    });
  });

  ipcMain.handle('obs:run-setup', () => {
    const paths = getAppPaths();
    return installObsCollection({
      port: SERVER_PORT,
      dataDir: paths.dataDir,
      stingerPath: path.join(paths.obsAssetsDir, 'ehbkr-stinger.webm')
    });
  });

  ipcMain.handle('app:open-external', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return false;
  });
}

app.on('second-instance', () => {
  createMainWindow();
});

app.whenReady().then(async () => {
  registerIpc();
  createSplashWindow();
  createTray();

  try {
    sendSplash('STARTING BROADCAST ENGINE...', `http://localhost:${SERVER_PORT}`, 20);
    await ensureBroadcastServer();

    const { installedRestart } = await runStartupUpdaterCheck();
    if (installedRestart) return;

    sendSplash('OPENING CONTROL PANEL...', 'Connecting Kick live feed', 100);
    createMainWindow();
  } catch (err) {
    console.error('[electron] startup failed:', err);
    sendSplash('STARTUP ERROR', err.message || 'Check port 3850', 100);
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (broadcast && typeof broadcast.stop === 'function') {
    try { broadcast.stop(); } catch {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || isQuitting) {
    app.quit();
  }
});
