const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gracePipWindow', {
  notifyReady: () => ipcRenderer.send('grace-pip:pip-ready'),
  requestFallback: () => ipcRenderer.send('grace-pip:need-fallback'),
  notifyRtcConnected: () => ipcRenderer.send('grace-pip:rtc-connected'),
  sendControl: (payload) => ipcRenderer.send('grace-pip:control', payload),
  sendSignal: (signal) => ipcRenderer.send('grace-pip:rtc-to-source', signal),
  onState: (cb) => ipcRenderer.on('grace-pip:state', (_e, data) => cb(data)),
  onSignal: (cb) => ipcRenderer.on('grace-pip:rtc-from-source', (_e, signal) => cb(signal)),
  onFrame: (cb) => ipcRenderer.on('grace-pip:frame', (_e, dataUrl) => cb(dataUrl))
});
