const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let pipWindow = null;
let sourceWebContents = null;
let initialized = false;

function registerPipIpc(getMainWindow, onReturnToTab) {
  if (initialized) return;
  initialized = true;

  ipcMain.on('grace-pip:open', (event, initialState) => {
    sourceWebContents = event.sender;

    if (pipWindow && !pipWindow.isDestroyed()) {
      pipWindow.show();
      pipWindow.focus();
      pipWindow.webContents.send('grace-pip:state', initialState);
      return;
    }

    pipWindow = new BrowserWindow({
      width: 440,
      height: 272,
      minWidth: 320,
      minHeight: 200,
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
        sandbox: false
      }
    });

    pipWindow.setAlwaysOnTop(true, 'floating');
    pipWindow.loadFile(path.join(__dirname, 'pip.html'));

    pipWindow.webContents.once('did-finish-load', () => {
      if (pipWindow && !pipWindow.isDestroyed()) {
        pipWindow.webContents.send('grace-pip:state', initialState);
      }
    });

    pipWindow.on('closed', () => {
      if (sourceWebContents && !sourceWebContents.isDestroyed()) {
        sourceWebContents.send('grace-pip:command', { action: 'cleanup' });
      }
      pipWindow = null;
    });
  });

  ipcMain.on('grace-pip:state', (_event, state) => {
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
      if (pipWindow && !pipWindow.isDestroyed()) {
        pipWindow.close();
      }
      return;
    }

    if (sourceWebContents && !sourceWebContents.isDestroyed()) {
      sourceWebContents.send('grace-pip:command', payload);
    }
  });

  ipcMain.on('grace-pip:rtc-to-pip', (_event, signal) => {
    if (pipWindow && !pipWindow.isDestroyed()) {
      pipWindow.webContents.send('grace-pip:rtc-from-source', signal);
    }
  });

  ipcMain.on('grace-pip:rtc-to-source', (_event, signal) => {
    if (sourceWebContents && !sourceWebContents.isDestroyed()) {
      sourceWebContents.send('grace-pip:rtc-from-pip', signal);
    }
  });
}

module.exports = { registerPipIpc };