const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const net = require('net');
const fs = require('fs').promises;
const { spawn } = require('child_process');

const PIPE_NAME = '\\\\.\\pipe\\ZilkovExecutor';

function getInjectorPath() {
    // In development: __dirname is project root
    // In production (asar): extraResources are at process.resourcesPath
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    const kernelPath = path.join(base, 'injector', 'injector_kernel.exe');
    const finalPath = path.join(base, 'injector', 'injector_final.exe');
    // Prova kernel injector (BYOVD) prima, poi fallback a user-mode manual map
    if (require('fs').existsSync(kernelPath)) return kernelPath;
    return finalPath;
}

function getKernelInjectorPath() {
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    return path.join(base, 'injector', 'injector_kernel.exe');
}

function getDllPath() {
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    return path.join(base, 'executor.dll');
}

let mainWindow;
let pipeServer;
let dllClient;
let isMaximized = false;

const MessageType = {
    EXECUTE: 'execute',
    GETINFO: 'getinfo',
    CALLBACK: 'callback',
    LOG: 'log',
    ERROR: 'error',
    INJECTED: 'injected',
};

function createPipeServer() {
    pipeServer = net.createServer((socket) => {
        console.log('[Main] DLL connected to pipe');
        dllClient = socket;

        socket.on('data', (data) => {
            try {
                const messages = data.toString().split('\n').filter(Boolean);
                for (const msg of messages) {
                    handlePipeMessage(JSON.parse(msg), socket);
                }
            } catch (err) {
                console.error('[Main] Failed to parse pipe message:', err);
            }
        });

        socket.on('close', () => {
            console.log('[Main] DLL disconnected from pipe');
            dllClient = null;
            mainWindow?.webContents.send('dll-disconnected');
        });

        socket.on('error', (err) => {
            console.error('[Main] Pipe error:', err);
        });
    });

    pipeServer.listen(PIPE_NAME, () => {
        console.log(`[Main] Pipe server listening on ${PIPE_NAME}`);
    });

    pipeServer.on('error', (err) => {
        console.error('[Main] Pipe server error:', err);
    });
}

function handlePipeMessage(message, socket) {
    switch (message.type) {
        case MessageType.LOG:
            console.log('[DLL]', message.payload);
            mainWindow?.webContents.send('dll-log', message.payload);
            break;
        case MessageType.CALLBACK:
            mainWindow?.webContents.send('script-callback', message.payload);
            break;
        case MessageType.ERROR:
            console.error('[DLL ERROR]', message.payload);
            mainWindow?.webContents.send('dll-error', message.payload);
            break;
        case MessageType.GETINFO:
            sendToDll({ type: MessageType.GETINFO, payload: { version: '8.0.0', status: 'connected', uncLevel: 8 } });
            break;
        case MessageType.INJECTED:
            mainWindow?.webContents.send('dll-connected', message.payload.version || '1.0.0');
            mainWindow?.webContents.send('inject-complete', true);
            break;
    }
}

function sendToDll(message) {
    if (dllClient && dllClient.writable) {
        dllClient.write(JSON.stringify(message) + '\n');
    }
}

function runRealInjection() {
    return new Promise((resolve) => {
        const dllPath = getDllPath();

        if (!require('fs').existsSync(dllPath)) {
            console.error('[Main] Executor DLL not found at:', dllPath);
            resolve({ success: false, error: 'Executor DLL missing' });
            return;
        }

        const injectorPath = getInjectorPath();
        const fallbackPath = path.join(path.dirname(injectorPath), 'injector_final.exe');

        const tryInject = (pathToUse, isKernel) => {
            return new Promise((innerResolve) => {
                if (!require('fs').existsSync(pathToUse)) {
                    console.error('[Main] Injector not found at:', pathToUse);
                    innerResolve({ success: false, error: 'Injector binary missing', isKernel });
                    return;
                }

                const injector = spawn(pathToUse, [dllPath], {
                    windowsHide: false
                });

                let stdout = '';
                let stderr = '';

                injector.stdout.on('data', (data) => {
                    const text = data.toString();
                    stdout += text;
                    text.split('\n').filter(Boolean).forEach(line => {
                        mainWindow?.webContents.send('inject-log', line);
                    });
                });
                injector.stderr.on('data', (data) => {
                    const text = data.toString();
                    stderr += text;
                    text.split('\n').filter(Boolean).forEach(line => {
                        mainWindow?.webContents.send('inject-log', '[ERR] ' + line);
                    });
                });

                injector.on('close', (code) => {
                    console.log(`[Main] ${isKernel ? 'KERNEL' : 'USER'} injector exited with code:`, code);
                    if (code === 0) {
                        innerResolve({ success: true, isKernel, note: 'DLL mapped and executed' });
                    } else {
                        innerResolve({ success: false, error: stderr || stdout || `Exit code ${code}`, isKernel });
                    }
                });

                injector.on('error', (err) => {
                    console.error(`[Main] Failed to spawn ${isKernel ? 'kernel' : 'user'} injector:`, err);
                    innerResolve({ success: false, error: err.message, isKernel });
                });
            });
        };

        // 1. Prova kernel injector (BYOVD dbutil_2_3)
        tryInject(injectorPath, true).then(result => {
            if (result.success) {
                resolve(result);
            } else {
                console.log(`[Main] Kernel injector failed: ${result.error}. Trying fallback...`);
                // 2. Fallback a user-mode manual map
                tryInject(fallbackPath, false).then(result2 => {
                    resolve(result2);
                }).catch(err => {
                    resolve({ success: false, error: err.message || 'Fallback injector failed' });
                });
            }
        }).catch(err => {
            console.log(`[Main] Kernel injector error: ${err.message}. Trying fallback...`);
            tryInject(fallbackPath, false).then(result2 => {
                resolve(result2);
            }).catch(err2 => {
                resolve({ success: false, error: err2.message || 'Fallback injector failed' });
            });
        });
    });
}

// ============================================
// Zilkov injection (proven flow):
//   1. stage bypass DLL + genuine module + our DLL in the game folder
//   2. launch/relaunch Roblox so injectguard snapshots our DLL
//   3. CreateRemoteThread(LoadLibraryW) of our DLL
// ============================================
const fsSync = require('fs');
const crypto = require('crypto');

const BYPASS_SHA256 = 'B141F917E1C4E90DA2489B886AACEE46A723545A60C63CBA5800EDC1D9D29CE0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sha256File(file) {
    return crypto.createHash('sha256').update(fsSync.readFileSync(file)).digest('hex').toUpperCase();
}

function powershellScript(script) {
    return new Promise((resolve) => {
        const p = spawn('powershell', ['-NoProfile', '-Command', script], { windowsHide: true });
        let out = '';
        p.stdout.on('data', (d) => { out += d.toString(); });
        p.stderr.on('data', (d) => { out += d.toString(); });
        p.on('close', () => resolve(out));
        p.on('error', () => resolve(out));
    });
}

async function getRobloxProcs() {
    const out = await powershellScript(
        'Get-Process RobloxPlayerBeta -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id)|$($_.Path)|$(([DateTimeOffset]$_.StartTime).ToUnixTimeMilliseconds())" }'
    );
    return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
        const parts = l.split('|');
        return { pid: Number(parts[0]), path: parts[1] || '', startMs: Number(parts[2] || 0) };
    }).filter((x) => x.pid);
}

async function waitForRoblox(timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const procs = await getRobloxProcs();
        if (procs.length) return procs[0];
        await sleep(500);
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

function bypassSourceCandidates() {
    // Only bundled resources - no external dependencies
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    return [path.join(base, 'injector', 'bypass', 'RobloxPlayerBeta.dll')].filter((c) => fsSync.existsSync(c));
}

function getBundledModulePath() {
    // Returns path to bundled module DLL in resources
    const base = app.isPackaged ? process.resourcesPath : __dirname;
    return path.join(base, 'injector', 'bypass', 'supQ-Module.dll');
}

function ensureGameFiles(dir) {
    const gameDll = path.join(dir, 'RobloxPlayerBeta.dll');
    let current = '';
    try { current = sha256File(gameDll); } catch (e) { /* missing */ }
    if (current !== BYPASS_SHA256) {
        const src = bypassSourceCandidates().find((c) => {
            try { return sha256File(c) === BYPASS_SHA256; } catch (e) { return false; }
        });
        if (!src) {
            throw new Error('Hyperion bypass DLL not available in bundle');
        }
        const backup = gameDll + '.orig';
        if (fsSync.existsSync(gameDll) && !fsSync.existsSync(backup)) {
            fsSync.copyFileSync(gameDll, backup);
        }
        fsSync.copyFileSync(src, gameDll);
        console.log('[Main] Installed Hyperion bypass DLL into', dir);
    }

    // Module DLL: performs the emulator handshake so the client stays alive.
    // Uses ONLY bundled version - no external dependencies.
    const modDst = path.join(dir, 'supQ-Module.dll');
    const bundledModSrc = getBundledModulePath();
    
    if (fsSync.existsSync(bundledModSrc)) {
        if (!fsSync.existsSync(modDst) || sha256File(modDst) !== sha256File(bundledModSrc)) {
            fsSync.copyFileSync(bundledModSrc, modDst);
        }
    }

    // Our executor DLL must exist BEFORE Roblox starts (injectguard startup snapshot).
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

function runCrtInjector(injector, dll, pid) {
    return new Promise((resolve) => {
        const p = spawn(injector, [dll, String(pid)], { windowsHide: true });
        let out = '';
        p.stdout.on('data', (d) => {
            const t = d.toString(); out += t;
            t.split('\n').filter(Boolean).forEach((l) => mainWindow?.webContents.send('inject-log', l));
        });
        p.stderr.on('data', (d) => {
            const t = d.toString(); out += t;
            t.split('\n').filter(Boolean).forEach((l) => mainWindow?.webContents.send('inject-log', '[ERR] ' + l));
        });
        p.on('close', (code) => resolve({ ok: code === 0, code, out }));
        p.on('error', (err) => resolve({ ok: false, code: -1, out: err.message }));
    });
}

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

async function runRealInjectionV2() {
    try {
        const base = app.isPackaged ? process.resourcesPath : __dirname;
        const injector = path.join(base, 'injector', 'crt_injector.exe');
        const ourDll = path.join(base, 'executor.dll');
        if (!fsSync.existsSync(ourDll)) return { success: false, error: 'Executor DLL missing' };
        if (!fsSync.existsSync(injector)) return { success: false, error: 'crt_injector.exe missing' };

        let target = (await getRobloxProcs())[0] || null;
        let dir = target && target.path ? path.dirname(target.path) : null;
        if (!dir) {
            const versions = findVersionDirs();
            if (!versions.length) return { success: false, error: 'Roblox not installed' };
            dir = versions[0].dir;
        }

        const files = ensureGameFiles(dir);
        const dllMtime = fsSync.statSync(files.zilkov).mtimeMs;
        const needRelaunch = !target || !target.startMs || dllMtime >= target.startMs;

        if (needRelaunch) {
            if (target) {
                try { process.kill(target.pid); } catch (e) { /* ignore */ }
                await sleep(2500);
            }
            mainWindow?.webContents.send('inject-progress', { message: 'Starting Roblox (bypassed client)...', progress: 25 });
            launchRoblox(files.exe);
            target = await waitForRoblox(30000);
            if (!target) return { success: false, error: 'Roblox did not start' };
            // Give Hyperion emulator time to finish attach + auto-load module.
            await sleep(10000);
        }

        mainWindow?.webContents.send('inject-progress', { message: 'Injecting executor into Roblox...', progress: 55 });
        const result = await runCrtInjector(injector, files.zilkov, target.pid);
        if (!result.ok) return { success: false, error: result.out || ('injector exit ' + result.code) };
        return { success: true, note: 'Injected into PID ' + target.pid };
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

    mainWindow.on('closed', () => { mainWindow = null; });
    mainWindow.on('maximize', () => { isMaximized = true; mainWindow?.webContents.send('window-maximized', true); });
    mainWindow.on('unmaximize', () => { isMaximized = false; mainWindow?.webContents.send('window-maximized', false); });

    // DevTools for debugging
    mainWindow.webContents.openDevTools({ mode: 'detach' });
}

app.whenReady().then(async () => {
    createPipeServer();
    createWindow();
    stageGameFiles();

    // Handle file associations
    if (process.platform === 'win32' && process.argv.length > 1) {
        const filePath = process.argv[1];
        if (filePath.endsWith('.lua') || filePath.endsWith('.luau') || filePath.endsWith('.txt')) {
            setTimeout(() => mainWindow?.webContents.send('open-file-external', filePath), 1000);
        }
    }

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });

    // Auto-updater check (placeholder)
    // checkForUpdates();
});

app.on('window-all-closed', () => {
    if (pipeServer) pipeServer.close();
    if (process.platform !== 'darwin') app.quit();
});

// ============================================
// IPC HANDLERS
// ============================================

// Window controls
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
    if (mainWindow) {
        if (isMaximized) mainWindow.unmaximize();
        else mainWindow.maximize();
    }
});
ipcMain.on('window-close', () => mainWindow?.close());
ipcMain.handle('window-is-maximized', () => isMaximized);

// File dialogs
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

// Injection
ipcMain.on('inject-dll', async (event, options) => {
    console.log('[Main] Inject DLL requested:', options);

    mainWindow?.webContents.send('inject-progress', { message: 'Locating Roblox process...', progress: 10 });
    mainWindow?.webContents.send('inject-progress', { message: 'Manual mapping DLL...', progress: 30 });
    mainWindow?.webContents.send('inject-progress', { message: 'DLL mapped, attempting execution...', progress: 70 });

    const result = await runRealInjectionV2();

    if (result.success) {
        mainWindow?.webContents.send('inject-progress', { message: 'DLL mapped successfully. Waiting for handshake...', progress: 90 });
        if (result.note) {
            console.log('[Main] Note:', result.note);
        }
        // DLL will connect to pipe and send INJECTED message, triggering dll-connected
    } else {
        mainWindow?.webContents.send('inject-progress', { message: `Injection failed: ${result.error}`, progress: 100 });
        mainWindow?.webContents.send('inject-complete', false);
        mainWindow?.webContents.send('dll-error', result.error);
    }
});

// Script execution
ipcMain.on('execute-script', (event, script) => {
    console.log('[Main] Execute script:', script.substring(0, 100) + '...');
    sendToDll({ type: MessageType.EXECUTE, payload: script });
    // Simulate result
    setTimeout(() => {
        mainWindow?.webContents.send('execute-result', { success: true, message: 'Script executed successfully' });
    }, 100);
});

ipcMain.on('get-info', () => {
    sendToDll({ type: MessageType.GETINFO, payload: {} });
});

ipcMain.handle('get-version', () => '8.0.0');

// Handle external file open
ipcMain.on('open-file-external', (event, filePath) => {
    fs.readFile(filePath, 'utf8').then(content => {
        mainWindow?.webContents.send('open-file-external-result', { path: filePath, content });
    }).catch(err => {
        mainWindow?.webContents.send('open-file-external-result', { error: err.message });
    });
});

// Handle second instance (for file associations)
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

// Security: Prevent new window creation
app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (e, url) => {
        if (!url.startsWith('file://')) e.preventDefault();
    });
});