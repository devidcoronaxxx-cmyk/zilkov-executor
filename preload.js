const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zilkov', {
    // Window controls
    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
    isMaximized: () => ipcRenderer.invoke('window-is-maximized'),

    // File operations
    saveFile: (content, defaultName) => ipcRenderer.invoke('save-file-dialog', { content, defaultName }),
    loadFile: () => ipcRenderer.invoke('load-file-dialog'),
    writeFile: (path, content) => ipcRenderer.invoke('write-file', { path, content }),
    readFile: (path) => ipcRenderer.invoke('read-file', { path }),

    // Injection
    injectDLL: (options) => ipcRenderer.send('inject-dll', options),
    openModdedClient: () => ipcRenderer.invoke('open-modded-client'),

    // Script execution
    executeScript: (script) => ipcRenderer.send('execute-script', script),

    // Info
    getInfo: () => ipcRenderer.send('get-info'),
    getVersion: () => ipcRenderer.invoke('get-version'),

    // Events from main
    onDllConnected: (callback) => ipcRenderer.on('dll-connected', (e, version) => callback(version)),
    onDllDisconnected: (callback) => ipcRenderer.on('dll-disconnected', () => callback()),
    onDllLog: (callback) => ipcRenderer.on('dll-log', (e, message) => callback(message)),
    onDllError: (callback) => ipcRenderer.on('dll-error', (e, message) => callback(message)),
    onScriptCallback: (callback) => ipcRenderer.on('script-callback', (e, data) => callback(data)),
    onExecuteResult: (callback) => ipcRenderer.on('execute-result', (e, result) => callback(result)),
    onInjectProgress: (callback) => ipcRenderer.on('inject-progress', (e, data) => callback(data)),
    onInjectComplete: (callback) => ipcRenderer.on('inject-complete', (e, success) => callback(success)),

    // Window state
    onMaximized: (callback) => ipcRenderer.on('window-maximized', (e, maximized) => callback(maximized)),

    // Cleanup
    removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel),
});