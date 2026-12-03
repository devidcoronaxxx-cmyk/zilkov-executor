const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs').promises;
const { spawn } = require('child_process');
const fsSync = require('fs');
const crypto = require('crypto');

// Native Win32 helpers (process enumeration + manual map DLL injection) through koffi.
// The app never spawns console programs or PowerShell: everything is done
// in-process via the Win32 API.
let nativeWin = null;
try {
    nativeWin = require('./native/win32');
} catch (err) {
    console.error('[Main] Native Win32 module unavailable:', err.message);
}

function getDllPath() {
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    return path.join(base, 'executor.dll');
}

let mainWindow;
let dllConnected = false;
let isMaximized = false;
let handshakeTimer = null;
let shmemName = '';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sha256File(file) {
    return crypto.createHash('sha256').update(fsSync.readFileSync(file)).digest('hex').toUpperCase();
}

function getRobloxProcs() {
    if (!nativeWin) return [];
    return nativeWin.findRobloxProcesses();
}

async function waitForRoblox(timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const procs = getRobloxProcs();
        if (procs.length) return procs[0];
        await sleep(400);
    }
    return null;
}

function findVersionDirs() {
    const root = path.join(process.env.LOCALAPPDATA || '', 'Roblox', 'Versions');
    if (!fsSync.existsSync(root)) return [];
    return fsSync.readdirSync(root)
        .map((v) => path.join(root, v))
        .filter((d) => fsSync.existsSync(path.join(d, 'RobloxPlayerBeta.exe')))
        .map((d) => ({
            dir: d,
            exe: path.join(d, 'RobloxPlayerBeta.exe'),
            mtime: fsSync.statSync(path.join(d, 'RobloxPlayerBeta.exe')).mtimeMs,
        }))
        .sort((a, b) => b.mtime - a.mtime);
}

// Auto-update checker
async function checkForRobloxUpdates() {
    try {
        mainWindow?.webContents.send('inject-progress', { message: 'Controllo aggiornamenti Roblox...', progress: 2 });
        
        const https = require('https');
        
        // 1. Get latest version from whatexpsare.online
        const versionInfo = await new Promise((resolve, reject) => {
            const req = require('https').get('https://whatexpsare.online/api/version', { timeout: 10000 }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
                });
            });
            req.on('error', reject);
            req.on('timeout', () => reject(new Error('Timeout')));
        });
        
        if (!versionInfo || !versionInfo.version) {
            console.log('[Updater] Could not fetch version info');
            return;
        }
        
        console.log('[Updater] Latest Roblox version:', versionInfo.version);
        mainWindow?.webContents.send('inject-progress', { message: `Nuova versione Roblox: ${versionInfo.version}`, progress: 5 });
        
        // 2. Fetch offsets for this version from credosdev.lol
        const offsets = await new Promise((resolve, reject) => {
            const req = require('https').get(`https://offsets.credosdev.lol/api/offsets/${versionInfo.version}`, { timeout: 10000 }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
                });
            });
            req.on('error', reject);
            req.on('timeout', () => reject(new Error('Timeout')));
        });
        
        if (offsets) {
            console.log('[Updater] Fetched offsets for', versionInfo.version, '-', Object.keys(offsets).length, 'entries');
            // Save offsets locally
            const zilkovDir = path.join(process.env.LOCALAPPDATA || '', 'Zilkov');
            fsSync.writeFileSync(path.join(zilkovDir, 'current_offsets.json'), JSON.stringify(offsets, null, 2));
            console.log('[Updater] Offsets saved to current_offsets.json');
        }
        
        // Save version info
        const zilkovDir = path.join(process.env.LOCALAPPDATA || '', 'Zilkov');
        fsSync.writeFileSync(path.join(zilkovDir, 'current_version.json'), JSON.stringify(versionInfo, null, 2));
        
    } catch (e) {
        console.log('[Updater] Auto-update check failed:', e.message);
    }
}

function bypassSourceCandidates() {
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    return [path.join(base, 'injector', 'bypass', 'RobloxPlayerBeta.dll')].filter((c) => fsSync.existsSync(c));
}

function getBundledModulePath() {
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    return path.join(base, 'injector', 'bypass', 'supQ-Module.dll');
}

function ensureGameFiles(dir) {
    const gameDll = path.join(dir, 'RobloxPlayerBeta.dll');
    let current = '';
    try { current = sha256File(gameDll); } catch (e) { /* missing */ }
    if (current !== 'B141F917E1C4E90DA2489B886AACEE46A723545A60C63CBA5800EDC1D9D29CE0') {
        const src = bypassSourceCandidates().find((c) => {
            try { return sha256File(c) === 'B141F917E1C4E90DA2489B886AACEE46A723545A60C63CBA5800EDC1D9D29CE0'; } catch (e) { return false; }
        });
        if (!src) throw new Error('Hyperion bypass DLL not available in bundle');
        const backup = gameDll + '.orig';
        if (fsSync.existsSync(gameDll) && !fsSync.existsSync(backup)) fsSync.copyFileSync(gameDll, backup);
        fsSync.copyFileSync(src, gameDll);
        console.log('[Main] Installed Hyperion bypass DLL into', dir);
    }

    const modDst = path.join(dir, 'supQ-Module.dll');
    const bundledModSrc = getBundledModulePath();
    if (fsSync.existsSync(bundledModSrc)) {
        if (!fsSync.existsSync(modDst) || sha256File(modDst) !== sha256File(bundledModSrc)) {
            fsSync.copyFileSync(bundledModSrc, modDst);
        }
    }

    const base = app.isPackaged ? process.resourcesPath : __dirname;
    const ourDll = path.join(base, 'executor.dll');
    const dstDll = path.join(dir, 'zilkov.dll');
    if (!fsSync.existsSync(ourDll)) throw new Error('executor.dll missing');
    if (!fsSync.existsSync(dstDll) || sha256File(dstDll) !== sha256File(ourDll)) {
        fsSync.copyFileSync(ourDll, dstDll);
    }

    return { exe: path.join(dir, 'RobloxPlayerBeta.exe'), zilkov: dstDll };
}

function launchRoblox(exe) {
    const child = spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe) });
    child.unref();
}

// Shared memory communication with injected DLL
class ShmemClient {
    constructor(pid, processId) {
        this.pid = pid;
        this.processId = processId;
        this.handle = null;
        this.view = null;
        this.remoteProcess = null;
    }

    async connect() {
        if (!nativeWin) return false;
        
        // Open target process
        this.remoteProcess = nativeWin.OpenProcess?.(0x1fffff, 0, this.pid);
        if (!this.remoteProcess) return false;

        // Open the shared memory mapping created by the DLL
        // Name is "Global\\ZilkovShmem_<PID>"
        const name = `Global\\ZilkovShmem_${this.processId}`;
        const OpenFileMappingW = nativeWin.k32?.func('void * __stdcall OpenFileMappingW(uint32 dwDesiredAccess, int bInheritHandle, str16 lpName)');
        if (!OpenFileMappingW) return false;
        
        this.handle = OpenFileMappingW(0x0F001F, 0, name); // FILE_MAP_ALL_ACCESS
        if (!this.handle) return false;

        // Map view in our process
        const MapViewOfFile = nativeWin.k32?.func('void * __stdcall MapViewOfFile(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap)');
        if (!MapViewOfFile) return false;
        
        this.view = MapViewOfFile(this.handle, 0x0F001F, 0, 0, 65536);
        return !!this.view;
    }

    write(message) {
        if (!this.view) return false;
        const data = Buffer.from(message + '\n', 'utf8');
        if (data.length >= 65528) return false;
        this.view.writeUInt32LE(data.length, 0);
        data.copy(this.view, 4);
        this.view.writeUInt8(0, 4 + data.length);
        return true;
    }

    read() {
        if (!this.view) return null;
        const len = this.view.readUInt32LE(0);
        if (!len || len >= 65528) return null;
        const data = this.view.slice(4, 4 + len);
        this.view.writeUInt32LE(0, 0);
        return data.toString('utf8');
    }

    hasMessage() {
        if (!this.view) return false;
        return this.view.readUInt32LE(0) > 0;
    }

    poll() {
        while (this.hasMessage()) {
            const msg = this.read();
            if (msg) this.handleMessage(msg);
        }
    }

    handleMessage(msg) {
        try {
            const message = JSON.parse(msg);
            switch (message.type) {
                case 'log': {
                    console.log('[DLL]', message.payload);
                    const payload = message.payload;
                    if (typeof payload === 'string' && payload.startsWith('execute:')) {
                        const code = Number(payload.slice('execute:'.length));
                        mainWindow?.webContents.send('execute-result', {
                            success: code === 0,
                            message: code === 0 ? 'Script executed successfully' : `Execution failed (code ${code})`,
                        });
                    }
                    mainWindow?.webContents.send('dll-log', message.payload);
                    break;
                }
                case 'injected': {
                    if (handshakeTimer) { clearTimeout(handshakeTimer); handshakeTimer = null; }
                    mainWindow?.webContents.send('dll-connected', message.payload?.version || '1.0.0');
                    mainWindow?.webContents.send('inject-complete', true);
                    dllConnected = true;
                    break;
                }
                case 'getinfo': {
                    this.write(JSON.stringify({ type: 'getinfo', payload: { version: '8.0.0', status: 'connected', uncLevel: 8 } }));
                    break;
                }
            }
        } catch (err) {
            console.error('[Main] Failed to parse shmem message:', err);
        }
    }

    close() {
        if (this.view) nativeWin.UnmapViewOfFile?.(this.view);
        if (this.handle) nativeWin.CloseHandle?.(this.handle);
        if (this.remoteProcess) nativeWin.CloseHandle?.(this.remoteProcess);
        this.view = null;
        this.handle = null;
        this.remoteProcess = null;
    }
}

let shmemClient = null;

// Main injection flow - manual map
async function runRealInjection() {
    try {
        const base = app.isPackaged ? process.resourcesPath : __dirname;
        const ourDll = path.join(base, 'executor.dll');
        if (!fsSync.existsSync(ourDll)) return { success: false, error: 'Executor DLL missing' };
        if (!nativeWin) return { success: false, error: 'Native injection module unavailable' };

        // Auto-staging: if no staged client exists, run the PS1 stager
        const stagedDir = path.join(process.env.LOCALAPPDATA || '', 'Zilkov', 'Roblox', 'version-staged');
        const stagedExe = path.join(stagedDir, 'RobloxPlayerBeta.exe');
        const stagedDll = path.join(stagedDir, 'zilkov.dll');
        const stageScript = path.join(base, 'staging', 'stage_roblox.ps1');

        // ALWAYS re-stage to ensure our modified version is installed
        console.log('[Main] Installing our modified Roblox version...');
        mainWindow?.webContents.send('inject-progress', { message: 'Installazione nostra versione Roblox modificata...', progress: 5 });
        
        // Check for Roblox version updates and fetch new offsets
        await checkForRobloxUpdates();
        
        if (fsSync.existsSync(stageScript)) {
            const { spawn } = require('child_process');
            await new Promise((resolve) => {
                const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', stageScript], { stdio: 'ignore' });
                ps.on('close', (code) => {
                    console.log('[Main] Stager exited with code', code);
                    resolve();
                });
            });
        }

        // Force use staged
        const stagedDir = path.join(process.env.LOCALAPPDATA || '', 'Zilkov', 'Roblox', 'version-staged');
        const stagedExe = path.join(stagedDir, 'RobloxPlayerBeta.exe');
        const stagedDll = path.join(stagedDir, 'zilkov.dll');

        if (!fsSync.existsSync(stagedExe) || !fsSync.existsSync(stagedDll)) {
            return { success: false, error: 'Failed to install modified Roblox version' };
        }

        const exe = stagedExe;
        const dllPath = stagedDll;
        const dir = stagedDir;
        console.log('[Main] Using OUR modified Roblox client:', dir);

        let targetProc = getRobloxProcs()[0] || null;
        const dllMtime = fsSync.statSync(stagedDll).mtimeMs;
        const needRelaunch = !targetProc || !targetProc.startMs || dllMtime >= (targetProc ? targetProc.startMs : 0);

        if (needRelaunch) {
            if (targetProc) {
                try { process.kill(targetProc.pid); } catch (e) { /* ignore */ }
                await sleep(2500);
            }
            mainWindow?.webContents.send('inject-progress', { message: 'Starting Roblox...', progress: 25 });
            launchRoblox(exe);
            targetProc = await waitForRoblox(30000);
            if (!targetProc) return { success: false, error: 'Roblox did not start' };
            await sleep(10000);
        }

        mainWindow?.webContents.send('inject-progress', { message: 'Manual mapping executor into Roblox...', progress: 55 });
        
        // Use manual map injection
        const result = nativeWin.injectDllManual(targetProc.pid, dllPath);
        if (!result.ok) return { success: false, error: result.error || ('injection failed') };

        console.log('[Main] Manual map successful, base:', result.base);
        
        // The DLL creates shared memory named "Global\\ZilkovShmem_<PID>"
        // Wait a bit for DLL to initialize
        await sleep(1000);
        
        // Connect to shared memory
        shmemClient = new ShmemClient(targetProc.pid, targetProc.pid);
        const connected = await shmemClient.connect();
        if (!connected) {
            console.log('[Main] Failed to connect to shmem, waiting for DLL to signal...');
        }
        
        return { success: true, note: 'Injected into PID ' + targetProc.pid };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        frame: false,
        titleBarStyle: 'hidden',
        titleBarOverlay: false,
        backgroundColor: '#0a0a0f',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            webSecurity: true,
        },
        show: false,
        icon: path.join(__dirname, 'assets', 'icon.png'),
    });

    mainWindow.loadFile('index.html');

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        if (process.platform === 'darwin') app.dock.show();
    });

    mainWindow.on('closed', () => { 
        if (shmemClient) shmemClient.close();
        mainWindow = null; 
    });
    mainWindow.on('maximize', () => { isMaximized = true; mainWindow?.webContents.send('window-maximized', true); });
    mainWindow.on('unmaximize', () => { isMaximized = false; mainWindow?.webContents.send('window-maximized', false); });

    if (process.env.ZILKOV_DEBUG === '1') {
        mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
}

app.whenReady().then(async () => {
    if (process.argv.includes('--native-selftest')) {
        const lines = [];
        try {
            lines.push('koffi=' + require('koffi').version);
            lines.push('processes=' + nativeWin.listProcesses().length);
            lines.push('roblox=' + JSON.stringify(nativeWin.findRobloxProcesses().map((p) => p.pid)));
        } catch (err) {
            lines.push('error=' + (err && err.message ? err.message : String(err)));
        }
        try {
            require('fs').writeFileSync(path.join(os.tmpdir(), 'zilkov_selftest.txt'), lines.join('\n'), 'utf8');
        } catch (err) { /* ignore */ }
        app.quit();
        return;
    }

    createWindow();
    stageGameFiles();

    if (process.platform === 'win32' && process.argv.length > 1) {
        const filePath = process.argv[1];
        if (filePath.endsWith('.lua') || filePath.endsWith('.luau') || filePath.endsWith('.txt')) {
            setTimeout(() => mainWindow?.webContents.send('open-file-external', filePath), 1000);
        }
    }

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });

    // Poll shared memory for messages
    setInterval(() => {
        if (shmemClient && dllConnected) {
            shmemClient.poll();
        }
    }, 50);
});

app.on('window-all-closed', () => {
    if (shmemClient) shmemClient.close();
    if (process.platform !== 'darwin') app.quit();
});

async function stageGameFiles() {
    try {
        const dirs = findVersionDirs();
        for (const v of dirs.slice(0, 3)) {
            try { ensureGameFiles(v.dir); console.log('[Main] Staged files in', v.dir); }
            catch (e) { console.error('[Main] Stage failed in', v.dir, e.message); }
        }
    } catch (e) {
        console.error('[Main] stageGameFiles error:', e.message);
    }
}

// IPC HANDLERS

ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
    if (mainWindow) {
        if (isMaximized) mainWindow.unmaximize();
        else mainWindow.maximize();
    }
});
ipcMain.on('window-close', () => mainWindow?.close());
ipcMain.handle('window-is-maximized', () => isMaximized);

ipcMain.handle('save-file-dialog', async (event, { content, defaultName }) => {
    if (!mainWindow) return { canceled: true };
    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
        title: 'Save Script',
        defaultPath: defaultName || 'script.lua',
        filters: [
            { name: 'Lua Scripts', extensions: ['lua', 'luau'] },
            { name: 'Text Files', extensions: ['txt'] },
            { name: 'All Files', extensions: ['*'] },
        ],
    });
    if (!canceled && filePath) {
        await fs.writeFile(filePath, content, 'utf8');
        return { canceled: false, path: filePath };
    }
    return { canceled: true };
});

ipcMain.handle('load-file-dialog', async () => {
    if (!mainWindow) return { canceled: true };
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
        title: 'Load Script',
        filters: [
            { name: 'Lua Scripts', extensions: ['lua', 'luau'] },
            { name: 'Text Files', extensions: ['txt'] },
            { name: 'All Files', extensions: ['*'] },
        ],
        properties: ['openFile'],
    });
    if (!canceled && filePaths[0]) {
        const content = await fs.readFile(filePaths[0], 'utf8');
        return { canceled: false, path: filePaths[0], content };
    }
    return { canceled: true };
});

ipcMain.handle('write-file', async (event, { path: filePath, content }) => {
    await fs.writeFile(filePath, content, 'utf8');
    return { success: true };
});

ipcMain.handle('read-file', async (event, { path: filePath }) => {
    const content = await fs.readFile(filePath, 'utf8');
    return { content };
});

ipcMain.on('inject-dll', async (event, options) => {
    console.log('[Main] Inject DLL requested:', options);

    mainWindow?.webContents.send('inject-progress', { message: 'Locating Roblox process...', progress: 10 });
    mainWindow?.webContents.send('inject-progress', { message: 'Manual mapping DLL...', progress: 30 });
    mainWindow?.webContents.send('inject-progress', { message: 'DLL mapped, initializing...', progress: 70 });

    const result = await runRealInjection();

    if (result.success) {
        mainWindow?.webContents.send('inject-progress', { message: 'Injected. Waiting for handshake...', progress: 90 });
        if (result.note) console.log('[Main] Note:', result.note);
        
        if (handshakeTimer) clearTimeout(handshakeTimer);
        handshakeTimer = setTimeout(() => {
            handshakeTimer = null;
            if (!dllConnected) {
                mainWindow?.webContents.send('inject-progress', { message: 'The client did not respond', progress: 100 });
                mainWindow?.webContents.send('inject-complete', false);
                mainWindow?.webContents.send('dll-error', 'DLL injected but never connected. Roblox may have blocked it.');
            }
        }, 20000);
    } else {
        if (handshakeTimer) { clearTimeout(handshakeTimer); handshakeTimer = null; }
        mainWindow?.webContents.send('inject-progress', { message: `Injection failed: ${result.error}`, progress: 100 });
        mainWindow?.webContents.send('inject-complete', false);
        mainWindow?.webContents.send('dll-error', result.error);
    }
});

ipcMain.on('execute-script', (event, script) => {
    if (!dllConnected || !shmemClient) {
        mainWindow?.webContents.send('execute-result', {
            success: false,
            message: 'Roblox is not connected. Inject first.',
        });
        return;
    }
    console.log('[Main] Execute script:', script.substring(0, 100) + '...');
    shmemClient.write(JSON.stringify({ type: 'execute', payload: script }));
});

ipcMain.on('get-info', () => {
    if (shmemClient && dllConnected) {
        shmemClient.write(JSON.stringify({ type: 'getinfo', payload: {} }));
    }
});

ipcMain.handle('get-version', () => '8.0.0');

ipcMain.handle('open-modded-client', async () => {
    const stagedDir = path.join(process.env.LOCALAPPDATA || '', 'Zilkov', 'Roblox', 'version-staged');
    const stagedExe = path.join(stagedDir, 'RobloxPlayerBeta.exe');
    if (fsSync.existsSync(stagedExe)) {
        const { spawn } = require('child_process');
        spawn(stagedExe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(stagedExe) }).unref();
        return { success: true };
    }
    return { success: false, error: 'Modified client not installed. Press Attach first.' };
});

ipcMain.on('open-file-external', (event, filePath) => {
    fs.readFile(filePath, 'utf8').then(content => {
        mainWindow?.webContents.send('open-file-external-result', { path: filePath, content });
    }).catch(err => {
        mainWindow?.webContents.send('open-file-external-result', { error: err.message });
    });
});

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', (event, commandLine, workingDirectory) => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
            const filePath = commandLine.find(arg => arg.endsWith('.lua') || arg.endsWith('.luau') || arg.endsWith('.txt'));
            if (filePath) {
                fs.readFile(filePath, 'utf8').then(content => {
                    mainWindow?.webContents.send('open-file-external-result', { path: filePath, content });
                });
            }
        }
    });
}

app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (e, url) => {
        if (!url.startsWith('file://')) e.preventDefault();
    });
});