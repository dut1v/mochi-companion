const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('check', {
  start: () => ipcRenderer.invoke('check:start'),
  save: (name, bytes) => ipcRenderer.invoke('check:save', name, bytes),
  frame: (width, height, rgba) => ipcRenderer.invoke('check:frame', width, height, rgba),
  done: (report) => ipcRenderer.send('check:done', report)
});
