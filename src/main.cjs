const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray } = require('electron');
const { CaptureError } = require('./capture.cjs');
const { identifyPlayback, NoMatchesFoundError, ShazamNetworkError } = require('./recognize.cjs');
const { LyricsError } = require('./lyrics.cjs');
const { readSettings, writeSettings, validateSettings, createShortcutManager } = require('./settings.cjs');
const { createLoginItem, LOGIN_FLAG } = require('./login-item.cjs');

const page = path.join(__dirname, 'index.html');
const mac = process.platform === 'darwin';
const icon = path.join(__dirname, mac ? '../assets/icon.png' : '../assets/icon.ico');
const whisperDirectory = app.isPackaged ? path.join(process.resourcesPath, 'whisper') : path.join(__dirname, '../vendor/whisper');
const surfaces = new Map();
const draggedPositions = new Map();
let tray;
let settings;
let settingsFile;
let activeSearch;
let recognition = { phase: 'idle' };
let quitting = false;
let openDesktopOnLaunch = !process.argv.includes(LOGIN_FLAG);
let loginItem;

const shortcuts = createShortcutManager(globalShortcut, {
  openShortcut: toggleOverlay,
  searchShortcut: searchFromShortcut,
});

function notify(surface, channel, message) {
  if (surface?.ready && !surface.window.isDestroyed()) surface.window.webContents.send(channel, message);
}

function publishRecognition(state) {
  recognition = state;
  for (const surface of surfaces.values()) notify(surface, 'recognition:state', state);
}

function preferenceModel() {
  return { settings, shortcuts: shortcuts.getActive(), startAtLogin: loginItem?.enabled() ?? null };
}

function presentation(surface) {
  return { view: surface.view, visible: surface.presented, dismissal: surface.dismissal };
}

async function findTrack() {
  if (activeSearch) return;
  const controller = new AbortController();
  const { signal } = controller;
  const duration = settings.captureSeconds;
  activeSearch = controller;
  publishRecognition({ phase: 'listening' });

  let outcome;
  try {
    const lyrics = settings.lyricsFallback ? {
      engineDirectory: whisperDirectory, cacheDirectory: path.join(app.getPath('userData'), 'models'), language: settings.lyricsLanguage,
    } : null;
    const track = await identifyPlayback(duration, signal, (phase, progress) => publishRecognition({ phase, progress }), lyrics);
    signal.throwIfAborted();
    outcome = { phase: 'match', track };
  } catch (error) {
    if (signal.aborted) {
      outcome = { phase: 'cancelled' };
    } else if (error instanceof CaptureError || error instanceof LyricsError) {
      outcome = { phase: error.code };
    } else if (error instanceof NoMatchesFoundError) {
      outcome = { phase: 'no-match' };
    } else if (error instanceof ShazamNetworkError) {
      outcome = { phase: error.status === 429 ? 'rate-limit' : 'network' };
    } else {
      console.error(error);
      outcome = { phase: 'error' };
    }
  } finally {
    activeSearch = null;
  }
  publishRecognition(outcome);
}

function placeOverlay(surface) {
  if (surface.moving) return;
  const display = screen.getAllDisplays().find((item) => item.id === surface.display?.id) ?? screen.getPrimaryDisplay();
  const workArea = display.workArea;
  const width = Math.min(500, workArea.width);
  const height = Math.min(surface.height, workArea.height);
  const offset = settings.position === 'center'
    ? (workArea.height - height) / 2
    : Math.min(workArea.height * 0.13, workArea.height - height);
  const anchor = draggedPositions.get(display.id);
  const x = anchor?.x ?? Math.round(workArea.x + (workArea.width - width) / 2);
  const y = anchor?.y ?? Math.round(workArea.y + offset);
  surface.window.setBounds({
    x: Math.max(workArea.x, Math.min(x, workArea.x + workArea.width - width)),
    y: Math.max(workArea.y, Math.min(y, workArea.y + workArea.height - height)),
    width,
    height,
  });
}

function showSurface(surface, view = 'home') {
  if (!surface) return;
  const { window } = surface;
  if (surface.kind === 'overlay' && !surface.presented) {
    surface.display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    placeOverlay(surface);
  }
  clearTimeout(surface.hideTimer);
  surface.presented = true;
  surface.view = view;
  if (!surface.ready) return;
  if (window.isMinimized()) window.restore();
  notify(surface, 'panel:presentation', presentation(surface));
  window.show();
  window.focus();
}

function hideSurface(surface) {
  if (!surface?.presented) return;
  surface.presented = false;
  surface.dismissal++;
  notify(surface, 'panel:presentation', presentation(surface));
  if (surface.kind === 'desktop') {
    surface.window.hide();
    return;
  }
  surface.hideTimer = setTimeout(() => {
    if (!surface.window.isDestroyed() && !surface.presented) surface.window.hide();
  }, 700);
}

function openOverlay() {
  const overlay = surfaces.get('overlay');
  const closed = !overlay?.presented;
  showSurface(overlay);
  if (settings.searchOnOpen && closed) void findTrack();
}

function toggleOverlay() {
  const overlay = surfaces.get('overlay');
  if (overlay?.presented && overlay.window.isFocused()) hideSurface(overlay);
  else openOverlay();
}

function searchFromShortcut() {
  showSurface(surfaces.get('overlay'));
  void findTrack();
}

function sourceSurface(event) {
  for (const surface of surfaces.values()) {
    const { window } = surface;
    if (window.isDestroyed() || event.sender !== window.webContents
      || event.senderFrame !== window.webContents.mainFrame) continue;
    try {
      return fileURLToPath(event.senderFrame.url) === page ? surface : null;
    } catch {
      return null;
    }
  }
  return null;
}

function handle(channel, action) {
  ipcMain.handle(channel, (event, ...args) => {
    const surface = sourceSurface(event);
    if (surface) return action(surface, ...args);
  });
}

handle('panel:model', (surface) => ({
  ...preferenceModel(), ...presentation(surface), kind: surface.kind, recognition,
}));
handle('panel:view', (surface, view) => {
  if (view === 'settings' && surface.kind === 'desktop') notify(surface, 'settings:changed', preferenceModel());
  if (view === 'home' || (view === 'settings' && surface.kind === 'desktop')) showSurface(surface, view);
});
handle('panel:hide', hideSurface);
handle('panel:dismissed', (surface, dismissal) => {
  if (surface.kind !== 'overlay' || surface.presented || dismissal !== surface.dismissal) return;
  clearTimeout(surface.hideTimer);
  surface.window.hide();
});
handle('panel:open-overlay', openOverlay);
handle('panel:resize', (surface, height) => {
  if (surface.kind !== 'overlay' || !Number.isInteger(height) || height < 145 || height > 650
    || surface.height === height) return;
  surface.height = height;
  placeOverlay(surface);
});

handle('recognition:start', () => { void findTrack(); });
handle('recognition:cancel', () => { activeSearch?.abort(); });

handle('settings:save', (surface, input) => {
  if (surface.kind !== 'desktop') return { error: 'invalid' };
  const result = validateSettings(input);
  if (result.error) return result;
  if (loginItem && typeof input.startAtLogin !== 'boolean') return { error: 'invalid' };
  const next = result.settings;
  const applied = shortcuts.update(next, settings, (value) => {
    const previous = loginItem?.enabled();
    const changed = loginItem && previous !== input.startAtLogin;
    if (changed) loginItem.set(input.startAtLogin);
    try {
      writeSettings(settingsFile, value);
    } catch (error) {
      if (changed) loginItem.set(previous);
      throw error;
    }
  });
  if (applied.error) return applied;
  if (settings.position !== next.position) draggedPositions.clear();
  settings = next;
  placeOverlay(surfaces.get('overlay'));
  for (const surface of surfaces.values()) notify(surface, 'settings:changed', preferenceModel());
  return { ok: true };
});

handle('track:copy', () => {
  if (recognition.phase !== 'match') return false;
  const { title, artist } = recognition.track;
  clipboard.writeText([title, artist].filter(Boolean).join(' — '));
  return true;
});

handle('track:open', async () => {
  const url = recognition.track?.songPage;
  if (!url) return false;
  await shell.openExternal(url);
  return true;
});

function createSurface(kind) {
  const overlay = kind === 'overlay';
  const geometry = overlay
    ? {
      width: 500, height: 228, frame: false, transparent: true, resizable: false,
      skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
    }
    : {
      width: 850, height: 620, minWidth: 620, minHeight: 500,
      backgroundColor: '#f6f5f0', titleBarStyle: 'hidden',
      titleBarOverlay: mac ? false : { color: '#f6f5f0', symbolColor: '#262823', height: 52 },
    };
  const window = new BrowserWindow({
    ...geometry,
    title: overlay ? 'SongLens · 빠른 패널' : 'SongLens',
    icon,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const surface = { kind, window, view: 'home', presented: false, dismissal: 0, height: 228, ready: false };
  surfaces.set(kind, surface);
  if (overlay) {
    window.on('will-move', () => { surface.moving = true; });
    window.on('moved', () => {
      if (!surface.moving) return;
      surface.moving = false;
      const bounds = window.getBounds();
      surface.display = screen.getDisplayMatching(bounds);
      draggedPositions.set(surface.display.id, { x: bounds.x, y: bounds.y });
      placeOverlay(surface);
    });
  }
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.once('ready-to-show', () => {
    surface.ready = true;
    if (surface.presented) showSurface(surface, surface.view);
  });
  window.on('blur', () => {
    if (overlay && settings.hideOnBlur) hideSurface(surface);
  });
  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    hideSurface(surface);
  });
  window.loadFile(page, { query: { surface: kind } });
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', (_event, argv) => {
    if (argv.includes(LOGIN_FLAG)) return;
    openDesktopOnLaunch = true;
    showSurface(surfaces.get('desktop'));
  });
  app.whenReady().then(() => {
    settingsFile = path.join(app.getPath('userData'), 'settings.json');
    settings = readSettings(settingsFile);
    if (mac && app.isPackaged) {
      const status = () => app.getLoginItemSettings();
      if (status().wasOpenedAtLogin) openDesktopOnLaunch = false;
      loginItem = {
        enabled: () => status().openAtLogin,
        set: on => app.setLoginItemSettings({ openAtLogin: on }),
      };
      const marker = path.join(app.getPath('userData'), 'mac-login-initialized.json');
      const fs = require('node:fs');
      if (app.isInApplicationsFolder() && !fs.existsSync(marker)) {
        try {
          if (status().status === 'not-registered') loginItem.set(true);
          writeSettings(marker, true);
        } catch (error) { console.error('macOS login item:', error.message); }
      }
    }
    if (app.isPackaged && process.platform === 'win32') {
      loginItem = createLoginItem(app, process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
        path.join(app.getPath('userData'), 'login-item-path.json'));
      try { loginItem.initialize(); } catch (error) { console.error('Windows startup registration:', error.message); }
    }
    Menu.setApplicationMenu(null);
    createSurface('desktop');
    if (openDesktopOnLaunch) showSurface(surfaces.get('desktop'));
    createSurface('overlay');
    const session = surfaces.get('desktop').window.webContents.session;
    session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.setPermissionCheckHandler(() => false);
    shortcuts.start(settings);

    tray = new Tray(mac ? nativeImage.createFromPath(icon).resize({ width: 18, height: 18 }) : icon);
    tray.setToolTip('SongLens');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'SongLens 열기', click: () => showSurface(surfaces.get('desktop')) },
      { label: '빠른 패널', click: openOverlay },
      { label: '노래 검색', click: searchFromShortcut },
      { type: 'separator' },
      { label: '종료', click: () => app.quit() },
    ]));
    tray.on('click', toggleOverlay);
  });
  app.on('activate', (_event, hasVisibleWindows) => {
    const desktop = surfaces.get('desktop');
    if (!hasVisibleWindows && desktop?.ready) showSurface(desktop);
  });
  app.on('before-quit', () => {
    quitting = true;
    activeSearch?.abort();
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
} else {
  app.quit();
}
