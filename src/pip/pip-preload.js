const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gracePipWindow', {
  sendControl: (payload) => ipcRenderer.send('grace-pip:control', payload),
  onState: (cb) => ipcRenderer.on('grace-pip:state', (_e, data) => cb(data))
});
