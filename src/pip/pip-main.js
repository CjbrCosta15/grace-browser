const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

let pipWindow = null;
let sourceWebContents = null;
let boundDestroyWc = null;
let initialized = false;
let pipReady = false;
let queuedSignals = [];
let lastInitialState = null;
let fallbackInterval = null;
let fallbackBusy = false;

function stopFallbackCapture() {
  if (fallbackInterval) {
    clearInterval(fallbackInterval);
    fallbackInterval = null;
  }
  fallbackBusy = false;
}

function startFallbackCapture() {
  stopFallbackCapture();
  fallbackInterval = setInterval(async () => {
    if (fallbackBusy) return;
    if (!pipWindow || pipWindow.isDestroyed()) {
      stopFallbackCapture();
      return;
    }
    if (!sourceWebContents || sourceWebContents.isDestroyed()) {
      stopFallbackCapture();
      return;
    }

    fallbackBusy = true;
    try {
      const rect = await sourceWebContents.executeJavaScript(`
        (() => {
          const videos = Array.from(document.querySelectorAll('video'));
          const v = videos.find(el => !el.paused && el.readyState >= 2 && el.videoWidth > 0)
                 || videos.find(el => el.readyState >= 2 && el.videoWidth > 0)
                 || videos[0];
          if (!v) return null;
          const r = v.getBoundingClientRect();
          if (r.width < 20 || r.height < 20) return null;
          const x = Math.max(0, Math.round(r.left));
          const y = Math.max(0, Math.round(r.top));
          const width = Math.min(window.innerWidth - x, Math.round(r.width));
          const height = Math.min(window.innerHeight - y, Math.round(r.height));
          if (width < 20 || height < 20) return null;
          return { x, y, width, height };
        })()
      `);

      if (rect && pipWindow && !pipWindow.isDestroyed() && sourceWebContents && !sourceWebContents.isDestroyed()) {
        const image = await sourceWebContents.capturePage(rect);
        if (!image.isEmpty() && pipWindow && !pipWindow.isDestroyed()) {
          const dataUrl = 'data:image/jpeg;base64,' + image.toJPEG(62).toString('base64');
          pipWindow.webContents.send('grace-pip:frame', dataUrl);
        }
      }
    } catch (_) {
      // Ignora frames transientes durante troca de pagina
    } finally {
      fallbackBusy = false;
    }
  }, 125);
}

function isPipOpenFor(wc) {
  return Boolean(
    pipWindow &&
    !pipWindow.isDestroyed() &&
    (!wc || sourceWebContents === wc)
  );
}

function closePip() {
  stopFallbackCapture();
  if (pipWindow && !pipWindow.isDestroyed()) {
    pipWindow.close();
  }
}

function registerPipIpc(getMainWindow, onReturnToTab) {
  if (initialized) {
    return { isPipOpenFor,
    getSourceWebContentsId: () => (sourceWebContents && !sourceWebContents.isDestroyed() ? sourceWebContents.id : null), closePip };
  }
  initialized = true;

  ipcMain.on('grace-pip:open', (event, initialState) => {
    sourceWebContents = event.sender;
    if (sourceWebContents && !sourceWebContents.isDestroyed() && boundDestroyWc !== sourceWebContents) {
      boundDestroyWc = sourceWebContents;
      sourceWebContents.once('destroyed', () => {
        if (sourceWebContents === boundDestroyWc) {
          boundDestroyWc = null;
          closePip();
        }
      });
    }
    lastInitialState = initialState || null;
    queuedSignals = [];
    stopFallbackCapture();
    if (typeof global.__graceSyncTabThrottling === "function") global.__graceSyncTabThrottling();

    if (pipWindow && !pipWindow.isDestroyed()) {
      pipWindow.show();
      pipWindow.focus();
      if (lastInitialState) {
        pipWindow.webContents.send('grace-pip:state', lastInitialState);
      }
      if (pipReady && sourceWebContents && !sourceWebContents.isDestroyed()) {
        sourceWebContents.send('grace-pip:rtc-from-pip', { type: 'ready' });
      }
      return;
    }

    pipReady = false;

    const wa = screen.getPrimaryDisplay().workArea;
    const pipW = 460;
    const pipH = 292;
    pipWindow = new BrowserWindow({
      x: Math.max(wa.x, wa.x + wa.width - pipW - 24),
      y: Math.max(wa.y, wa.y + wa.height - pipH - 24),
      width: 460,
      height: 292,
      minWidth: 320,
      minHeight: 210,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: true,
      maximizable: false,
      fullscreenable: false,
      backgroundColor: '#17161A',
      webPreferences: {
        preload: path.join(__dirname, 'pip-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        backgroundThrottling: false
      }
    });

    pipWindow.setAlwaysOnTop(true, 'floating');
    pipWindow.loadFile(path.join(__dirname, 'pip.html'));

    pipWindow.on('closed', () => {
      stopFallbackCapture();
      pipReady = false;
      queuedSignals = [];
      if (sourceWebContents && !sourceWebContents.isDestroyed()) {
        sourceWebContents.send('grace-pip:command', { action: 'cleanup' });
      }
      pipWindow = null;
      sourceWebContents = null;
      if (typeof global.__graceSyncTabThrottling === "function") global.__graceSyncTabThrottling();
    });
  });

  ipcMain.on('grace-pip:pip-ready', () => {
    pipReady = true;
    if (pipWindow && !pipWindow.isDestroyed() && lastInitialState) {
      pipWindow.webContents.send('grace-pip:state', lastInitialState);
    }
    if (pipWindow && !pipWindow.isDestroyed() && queuedSignals.length > 0) {
      for (const sig of queuedSignals) {
        pipWindow.webContents.send('grace-pip:rtc-from-source', sig);
      }
      queuedSignals = [];
    }
    if (sourceWebContents && !sourceWebContents.isDestroyed()) {
      sourceWebContents.send('grace-pip:rtc-from-pip', { type: 'ready' });
    }
  });

  ipcMain.on('grace-pip:close-request', () => {
    closePip();
  });

  ipcMain.on('grace-pip:need-fallback', () => {
    if (sourceWebContents && !sourceWebContents.isDestroyed()) {
      sourceWebContents.send('grace-pip:command', { action: 'fallback-active' });
    }
    startFallbackCapture();
  });

  ipcMain.on('grace-pip:rtc-connected', () => {
    stopFallbackCapture();
  });

  ipcMain.on('grace-pip:state', (_event, state) => {
    lastInitialState = state;
    if (pipWindow && !pipWindow.isDestroyed()) {
      pipWindow.webContents.send('grace-pip:state', state);
    }
  });

  ipcMain.on('grace-pip:frame', (_event, dataUrl) => {
    if (pipWindow && !pipWindow.isDestroyed()) {
      pipWindow.webContents.send('grace-pip:frame', dataUrl);
    }
  });

  ipcMain.on('grace-pip:control', (_event, payload) => {
    if (payload && payload.action === 'return-to-tab') {
      const mainWin = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (mainWin && !mainWin.isDestroyed()) {
        if (mainWin.isMinimized()) mainWin.restore();
        mainWin.show();
        mainWin.focus();
      }
      if (typeof onReturnToTab === 'function' && sourceWebContents && !sourceWebContents.isDestroyed()) {
        try { onReturnToTab(sourceWebContents); } catch (_) {}
      }
      if (sourceWebContents && !sourceWebContents.isDestroyed()) {
        sourceWebContents.focus();
      }
      closePip();
      return;
    }

    if (sourceWebContents && !sourceWebContents.isDestroyed()) {
      sourceWebContents.send('grace-pip:command', payload);
    }
  });

  ipcMain.on('grace-pip:rtc-to-pip', (_event, signal) => {
    if (!pipWindow || pipWindow.isDestroyed()) return;
    if (pipReady) {
      pipWindow.webContents.send('grace-pip:rtc-from-source', signal);
    } else if (queuedSignals.length < 60) {
      queuedSignals.push(signal);
    }
  });

  ipcMain.on('grace-pip:rtc-to-source', (_event, signal) => {
    if (sourceWebContents && !sourceWebContents.isDestroyed()) {
      sourceWebContents.send('grace-pip:rtc-from-pip', signal);
    }
  });

  return { isPipOpenFor, getSourceWebContentsId: () => (sourceWebContents && !sourceWebContents.isDestroyed() ? sourceWebContents.id : null), closePip };
}

module.exports = { registerPipIpc, isPipOpenFor, closePip };
