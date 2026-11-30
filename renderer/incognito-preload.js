const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gracePrivateAPI', {
  getConfig: () => ipcRenderer.invoke('priv-get-config'),
  suggest: (q) => ipcRenderer.invoke('priv-omnibox-suggest', q),
  closeWindow: () => ipcRenderer.invoke('priv-close-window'),
  onOpenTabUrl: (cb) => {
    const fn = (_e, url) => { if (typeof cb === 'function') cb(url); };
    ipcRenderer.on('priv-open-tab-url', fn);
    return () => ipcRenderer.removeListener('priv-open-tab-url', fn);
  },
  getNeuroPrefs: () => ipcRenderer.invoke('grace-neuro-get-prefs'),
  setNeuroPrefs: (prefs) => ipcRenderer.invoke('grace-neuro-set-prefs', prefs),
  onNeuroPrefsChanged: (cb) => {
    const fn = (_e, p) => { if (typeof cb === 'function') cb(p); };
    ipcRenderer.on('grace-neuro-prefs-changed', fn);
    return () => ipcRenderer.removeListener('grace-neuro-prefs-changed', fn);
  }
});
