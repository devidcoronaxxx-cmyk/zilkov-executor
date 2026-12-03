#!/usr/bin/env node
/**
 * Zilkov Roblox Version/Offset Fetcher
 * Fetches latest Roblox version from whatexpsare.online
 * Fetches offsets from offsets.credosdev.lol
 * Updates local files automatically
 */

const https = require('https');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const EXPS_API = 'https://whatexpsare.online/api/version';
const OFFSETS_API = 'https://offsets.credosdev.lol/api/offsets';
const VERSIONS_DIR = path.join(process.env.LOCALAPPDATA || '', 'Roblox', 'Versions');
const ZILKOV_DIR = path.join(process.env.LOCALAPPDATA || '', 'Zilkov');
const STAGE_DIR = path.join(ZILKOV_DIR, 'Roblox', 'version-staged');
const VERSION_FILE = path.join(ZILKOV_DIR, 'current_version.json');
const OFFSETS_FILE = path.join(ZILKOV_DIR, 'current_offsets.json');

function httpGet(url) {
    return new Promise((resolve, reject) => {
        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
            });
        }).on('error', reject);
    });
}

async function fetchLatestVersion() {
    try {
        console.log('[Updater] Fetching latest Roblox version from whatexpsare.online...');
        const data = await httpGet(EXPS_API);
        // Expected response: { "version": "version-xxxxxxxxxxxxxxxx", "hash": "...", "url": "..." }
        if (data && data.version) {
            console.log('[Updater] Latest version:', data.version);
            return data;
        }
        throw new Error('Invalid response from whatexpsare.online');
    } catch (e) {
        console.error('[Updater] Failed to fetch version:', e.message);
        return null;
    }
}

async function fetchOffsets(version) {
    try {
        console.log('[Updater] Fetching offsets for', version, 'from offsets.credosdev.lol...');
        const data = await httpGet(`${OFFSETS_API}/${version}`);
        // Expected: { "DataModel": 0x1F8, "ScriptContext": 0x440, "luaL_loadstring": 0x255B230, ... }
        if (data) {
            console.log('[Updater] Offsets fetched:', Object.keys(data).length, 'entries');
            return data;
        }
        throw new Error('Invalid offsets response');
    } catch (e) {
        console.error('[Updater] Failed to fetch offsets:', e.message);
        return null;
    }
}

function getInstalledVersions() {
    if (!fs.existsSync(VERSIONS_DIR)) return [];
    return fs.readdirSync(VERSIONS_DIR)
        .filter(d => d.startsWith('version-'))
        .map(d => ({ name: d, path: path.join(VERSIONS_DIR, d), mtime: fs.statSync(path.join(VERSIONS_DIR, d)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
}

async function downloadRobloxVersion(versionInfo) {
    // whatexpsare.online provides direct download URL for the version
    if (!versionInfo.url) {
        console.error('[Updater] No download URL provided');
        return false;
    }
    
    const installerPath = path.join(process.env.TEMP || '', `RobloxPlayerInstaller_${versionInfo.version}.exe`);
    
    console.log('[Updater] Downloading Roblox installer from', versionInfo.url);
    return new Promise((resolve) => {
        const file = fs.createWriteStream(installerPath);
        https.get(versionInfo.url, (res) => {
            res.pipe(file);
            file.on('finish', () => {
                file.close();
                console.log('[Updater] Installer downloaded:', installerPath);
                resolve(installerPath);
            });
        }).on('error', (e) => {
            console.error('[Updater] Download failed:', e.message);
            resolve(false);
        });
    });
}

async function installRobloxVersion(installerPath, targetVersion) {
    // Run installer silently to install the specific version
    // Roblox installer extracts to %LOCALAPPDATA%\Roblox\Versions\version-xxx
    return new Promise((resolve) => {
        const ps = spawn(installerPath, ['/quiet', '/norestart'], { stdio: 'ignore' });
        ps.on('close', (code) => {
            if (code === 0) {
                console.log('[Updater] Roblox version installed');
                // Wait a bit for extraction to complete
                setTimeout(() => resolve(true), 5000);
            } else {
                console.error('[Updater] Installer exited with code', code);
                resolve(false);
            }
        });
    });
}

async function runStager() {
    const stageScript = path.join(__dirname, 'staging', 'stage_roblox.ps1');
    return new Promise((resolve) => {
        const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', stageScript], { stdio: 'inherit' });
        ps.on('close', (code) => {
            console.log('[Updater] Stager exited with code', code);
            resolve(code === 0);
        });
    });
}

async function updateOffsetsInDllmain(offsets) {
    const dllmainPath = path.join(__dirname, 'executor', 'dllmain.cpp');
    let content = fs.readFileSync(dllmainPath, 'utf8');
    
    // Update offsets in the Offsets namespace
    for (const [key, value] of Object.entries(offsets)) {
        const regex = new RegExp(`inline constexpr uintptr_t ${key} = 0x[0-9A-Fa-f]+;`);
        const replacement = `inline constexpr uintptr_t ${key} = ${value};`;
        if (regex.test(content)) {
            content = content.replace(regex, replacement);
            console.log('[Updater] Updated offset:', key, '->', value);
        }
    }
    
    fs.writeFileSync(dllmainPath, content);
    console.log('[Updater] dllmain.cpp offsets updated');
}

async function main() {
    console.log('=== Zilkov Auto Updater ===');
    
    // 1. Fetch latest version
    const versionInfo = await fetchLatestVersion();
    if (!versionInfo) {
        console.error('Failed to get latest version');
        process.exit(1);
    }
    
    // 2. Check if we already have this version installed
    const installed = getInstalledVersions();
    const alreadyInstalled = installed.some(v => v.name === versionInfo.version);
    
    if (!alreadyInstalled) {
        console.log('[Updater] New version available:', versionInfo.version);
        
        // 3. Download and install
        const installerPath = await downloadRobloxVersion(versionInfo);
        if (installerPath) {
            const ok = await installRobloxVersion(installerPath, versionInfo.version);
            if (!ok) {
                console.error('Failed to install Roblox version');
                process.exit(1);
            }
        } else {
            console.error('Failed to download installer');
            process.exit(1);
        }
    } else {
        console.log('[Updater] Version already installed:', versionInfo.version);
    }
    
    // 4. Fetch offsets for this version
    const offsets = await fetchOffsets(versionInfo.version);
    if (offsets) {
        // Save offsets locally
        fs.writeFileSync(OFFSETS_FILE, JSON.stringify(offsets, null, 2));
        // Update dllmain.cpp
        await updateOffsetsInDllmain(offsets);
    }
    
    // 5. Run stager to create our modified client
    console.log('[Updater] Running stager to create modified client...');
    const stagerOk = await runStager();
    if (!stagerOk) {
        console.error('Stager failed');
        process.exit(1);
    }
    
    // 6. Save current version
    fs.writeFileSync(VERSION_FILE, JSON.stringify(versionInfo, null, 2));
    
    console.log('[Updater] All done! Modified client ready.');
}

main().catch(e => {
    console.error('Updater failed:', e);
    process.exit(1);
});