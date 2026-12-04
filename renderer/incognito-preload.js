const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gracePrivateAPI', {
  getConfig: () => ipcRenderer.invoke('priv-get-config'),
  suggest: (q) => ipcRenderer.invoke('priv-omnibox-suggest', q),
  closeWindow: () => ipcRenderer.invoke('priv-close-window'),
  cycleAudioBoost: () => ipcRenderer.invoke('priv-cycle-audio-boost'),
  getAudioBoost: () => ipcRenderer.invoke('priv-get-audio-boost'),
  onAudioBoostChanged: (cb) => {
    const fn = (_e, st) => { if (typeof cb === 'function') cb(st); };
    ipcRenderer.on('priv-audio-boost-changed', fn);
    return () => ipcRenderer.removeListener('priv-audio-boost-changed', fn);
  },
  getPipStatus: () => ipcRenderer.invoke('priv-pip-status'),
  closePip: () => ipcRenderer.invoke('priv-pip-close'),
  togglePipForWc: (wcId) => ipcRenderer.invoke('priv-pip-toggle-wc', wcId),
  syncThrottling: (wcId) => ipcRenderer.invoke('priv-sync-throttling', wcId),
  onPipStateChanged: (cb) => {
    const fn = (_e, st) => { if (typeof cb === 'function') cb(st); };
    ipcRenderer.on('priv-pip-state-changed', fn);
    return () => ipcRenderer.removeListener('priv-pip-state-changed', fn);
  },
  onPipReturnTab: (cb) => {
    const fn = (_e, targetWcId) => { if (typeof cb === 'function') cb(targetWcId); };
    ipcRenderer.on('priv-pip-return-tab', fn);
    return () => ipcRenderer.removeListener('priv-pip-return-tab', fn);
  },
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