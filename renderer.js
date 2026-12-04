// Zilkov Executor - Renderer (Potassium-style, defensive)
console.log('[Renderer] Script loading...');

const state = {
    connected: false,
    injecting: false,
    startTime: Date.now(),
    autoInject: false,
    panelCollapsed: false,
    terminalOpen: true,
    tabs: [
        { id: 1, name: 'Welcome', content: '-- Welcome to Zilkov Executor 8.0.0\n-- Open-source Roblox Lua executor | partial UNC coverage\n-- Detection is not guaranteed: Byfron updates constantly, bans are possible.\n--\n-- 1. Press Attach (F5) to inject into Roblox\n-- 2. Write or paste a script in this tab\n-- 3. Press Run (F6) to execute it\n--\n-- Shortcuts: F5 Attach | F6 Run | F7 Clear | Ctrl+O Open | Ctrl+S Save\n\nprint("Hello, Zilkov!")', dirty: false },
        { id: 2, name: 'Untitled 1', content: '', dirty: false },
    ],
    activeTabId: 2,
    nextTabId: 3,
    untitledCount: 1,
};

const els = {};

function cacheElements() {
    const ids = [
        // Header
        'minBtn', 'maxBtn', 'closeBtn',
        // Top Nav
        'navHome', 'navEditor', 'navScriptHub', 'navConsole', 'navProfile', 'navSettings',
        // Editor
        'tabBar', 'addTab', 'codeEditor', 'lineNumbers',
        // Terminal
        'terminalPanel', 'terminalOutput', 'termClear', 'termToggle', 'termEmpty', 'termSearch',
        // Side Panel
        'sidePanel', 'panelToggle', 'panelSearch', 'scriptList',
        // Footer / tab actions
        'attachBtn', 'openModdedBtn', 'autoInjectToggle',
        'runBtn', 'clearBtn', 'openBtn', 'saveBtn',
        // Status bar
        'statusTab', 'statusPos', 'statusConn', 'statusDot',
        // Overlays
        'injectOverlay', 'injectStatus', 'toastContainer',
        // Modal
        'modal', 'modalTitle', 'modalMessage', 'modalCancel', 'modalConfirm',
        // Script Hub
        'scriptHubOverlay', 'scriptHubBackdrop', 'scriptHubClose', 'scriptHubSearch', 'scriptHubList', 'scriptHubSources', 'scriptHubBtn',
        // File inputs
        'fileLoadInput',
    ];
    ids.forEach(id => { els[id] = document.getElementById(id); });
    console.log('[Renderer] cacheElements done');
}

// ============================================
// UTILITY
// ============================================
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
function debounce(fn, ms) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ============================================
// TOAST
// ============================================
function showToast(message, type = 'info', duration = 4000) {
    if (!els.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icons = {
        success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
        error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
        info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
    };
    toast.innerHTML = `${icons[type] || icons.info}<span>${escapeHtml(message)}</span>`;
    els.toastContainer.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, duration);
}

// ============================================
// NOTIFICATION (consistent overlay-style)
// ============================================
function showNotification(title, message, type = 'info') {
    // Create or get notification overlay
    let overlay = document.getElementById('notificationOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'notificationOverlay';
        overlay.className = 'notification-overlay';
        document.body.appendChild(overlay);
    }
    
    const icons = {
        success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
        error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
        info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
    };
    
    const colors = {
        success: 'var(--accent)',
        error: 'var(--danger)',
        info: 'var(--info)',
    };
    
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = `
        <div class="notification-icon" style="color: ${colors[type] || colors.info}">${icons[type] || icons.info}</div>
        <div class="notification-content">
            <div class="notification-title">${escapeHtml(title)}</div>
            <div class="notification-message">${escapeHtml(message)}</div>
        </div>
        <button class="notification-close" aria-label="Close">&times;</button>
    `;
    
    overlay.appendChild(notification);
    requestAnimationFrame(() => notification.classList.add('show'));
    
    const close = () => {
        notification.classList.remove('show');
        setTimeout(() => notification.remove(), 300);
    };
    
    notification.querySelector('.notification-close').onclick = close;
    notification.onclick = (e) => { if (e.target === notification) close(); };
    setTimeout(close, 6000);
}

// ============================================
// LOG CONSOLE / TERMINAL
// ============================================
function logConsole(message, type = 'info') {
    console.log(`[${type.toUpperCase()}] ${message}`);
    // Only log to terminal for script execution, not connection status
    if (type === 'success' || type === 'error') {
        logToTerminal(message, type);
    }
}

function logToTerminal(message, type = 'info') {
    if (!els.terminalOutput) return;
    if (els.termEmpty) els.termEmpty.style.display = 'none';
    const time = new Date().toLocaleTimeString().split(' ')[0];
    const line = document.createElement('div');
    line.className = 'terminal-line';
    const typeClass = {
        info: 'terminal-type-info',
        success: 'terminal-type-success',
        error: 'terminal-type-error',
        warn: 'terminal-type-warn',
        dim: 'terminal-type-dim',
    }[type] || 'terminal-type-info';
    line.innerHTML = `
        <span class="terminal-time">[${time}]</span>
        <span class="${typeClass}">${escapeHtml(message)}</span>
    `;
    const filter = (els.termSearch && els.termSearch.value || '').trim().toLowerCase();
    if (filter && !message.toLowerCase().includes(filter)) line.style.display = 'none';
    els.terminalOutput.appendChild(line);
    els.terminalOutput.scrollTop = els.terminalOutput.scrollHeight;
    if (state.terminalOpen === false) toggleTerminal();
}

// Explicit terminal logging for script execution
function logTerminal(message, type = 'info') {
    logToTerminal(message, type);
}

// Terminal controls
function setupTerminal() {
    if (els.termToggle) {
        els.termToggle.onclick = () => toggleTerminal();
    }
    if (els.termClear) {
        els.termClear.onclick = () => clearTerminal();
    }
    if (els.termSearch) {
        els.termSearch.oninput = () => {
            const q = els.termSearch.value.trim().toLowerCase();
            els.terminalOutput.querySelectorAll('.terminal-line').forEach((line) => {
                line.style.display = !q || line.textContent.toLowerCase().includes(q) ? '' : 'none';
            });
        };
    }
}

function toggleTerminal() {
    state.terminalOpen = !state.terminalOpen;
    if (els.terminalPanel) {
        els.terminalPanel.classList.toggle('collapsed', !state.terminalOpen);
    }
    if (els.termToggle) els.termToggle.textContent = state.terminalOpen ? '▾' : '▸';
}

function clearTerminal() {
    if (els.terminalOutput) els.terminalOutput.innerHTML = '';
    if (els.termSearch) els.termSearch.value = '';
    if (els.termEmpty) els.termEmpty.style.display = 'flex';
}

// ============================================
// LINE NUMBERS
// ============================================
function updateLineNumbers() {
    if (!els.codeEditor || !els.lineNumbers) return;
    const lines = els.codeEditor.value.split('\n').length;
    els.lineNumbers.innerHTML = Array.from({ length: Math.max(lines, 1) }, (_, i) => i + 1).join('\n');
    // Sync scroll
    els.lineNumbers.scrollTop = els.codeEditor.scrollTop;
}

function updateStatus() {
    if (els.codeEditor && els.statusPos) {
        const value = els.codeEditor.value;
        const pos = els.codeEditor.selectionStart || 0;
        const before = value.slice(0, pos);
        const line = before.split('\n').length;
        const col = pos - before.lastIndexOf('\n');
        els.statusPos.textContent = `Ln ${line}, Col ${col}`;
    }
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    if (els.statusTab && tab) els.statusTab.textContent = tab.name;
}

function setConnectionStatus(label, kind) {
    if (els.statusConn) els.statusConn.textContent = label;
    if (els.statusDot) els.statusDot.className = 'status-dot' + (kind ? ' ' + kind : '');
}

// ============================================
// TABS
// ============================================
function renderTabs() {
    if (!els.tabBar) return;
    els.tabBar.innerHTML = '';
    state.tabs.forEach(tab => {
        const div = document.createElement('div');
        div.className = `tab${tab.id === state.activeTabId ? ' active' : ''}`;
        div.dataset.tab = tab.id;
        div.innerHTML = `
            <span class="tab-label">${escapeHtml(tab.name)}</span>
            ${tab.dirty ? '<span class="tab-dot"></span>' : ''}
            <button class="tab-close" data-tab="${tab.id}">×</button>
        `;
        div.onclick = (e) => {
            if (!e.target.classList.contains('tab-close')) switchTab(tab.id);
        };
        div.querySelector('.tab-close').onclick = (e) => {
            e.stopPropagation();
            closeTab(tab.id);
        };
        els.tabBar.appendChild(div);
    });
}

function switchTab(id) {
    const tab = state.tabs.find(t => t.id === id);
    if (!tab) return;
    saveCurrentTabContent();
    state.activeTabId = id;
    els.codeEditor.value = tab.content;
    updateLineNumbers();
    renderTabs();
    updateStatus();
    logConsole(`Switched to tab: ${tab.name}`);
}

function saveCurrentTabContent() {
    const tab = state.tabs.find(t => t.id === state.activeTabId);
    if (tab) tab.content = els.codeEditor.value;
}

function newTab() {
    saveCurrentTabContent();
    state.untitledCount += 1;
    const tab = { id: state.nextTabId++, name: `Untitled ${state.untitledCount}`, content: '', dirty: false };
    state.tabs.push(tab);
    switchTab(tab.id);
}

function closeTab(id) {
    if (state.tabs.length <= 1) return;
    const idx = state.tabs.findIndex(t => t.id === id);
    if (idx === -1) return;
    state.tabs.splice(idx, 1);
    if (state.activeTabId === id) {
        switchTab(state.tabs[Math.max(0, idx - 1)].id);
    }
    renderTabs();
}

// ============================================
// EDITOR ACTIONS
// ============================================
function executeScript() {
    if (!els.codeEditor) return;
    const script = els.codeEditor.value.trim();
    if (!script) { showToast('Nothing to execute', 'warning'); return; }
    if (!state.connected) {
        showNotification('Roblox Not Connected', 'Please attach to Roblox first before executing scripts.', 'error');
        return;
    }
    logTerminal(`Executing script (${script.length} bytes)...`, 'info');
    if (window.zilkov && window.zilkov.executeScript) {
        window.zilkov.executeScript(script);
    }
}

function markDirty() {
    const tab = state.tabs.find(t => t.id === state.activeTabId);
    if (!tab) return;
    const wasDirty = tab.dirty;
    tab.dirty = true;
    if (!wasDirty) renderTabs();
}

function clearEditor() {
    if (!els.codeEditor) return;
    els.codeEditor.value = '';
    updateLineNumbers();
    saveCurrentTabContent();
    markDirty();
    updateStatus();
    logConsole('Editor cleared', 'info');
}

function loadFile() {
    if (els.fileLoadInput) els.fileLoadInput.click();
}

function saveFile() {
    if (!els.codeEditor) return;
    const script = els.codeEditor.value;
    const blob = new Blob([script], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'script.lua';
    a.click();
    URL.revokeObjectURL(url);
    const tab = state.tabs.find(t => t.id === state.activeTabId);
    if (tab) tab.dirty = false;
    renderTabs();
    showToast('Saved to script.lua', 'success');
}

function copyScript() {
    if (!els.codeEditor) return;
    navigator.clipboard.writeText(els.codeEditor.value);
    showToast('Copied to clipboard', 'success');
}

function attachInject() {
    if (state.injecting) return;
    if (state.connected) { showToast('Already connected', 'info'); return; }
    state.injecting = true;
    setConnectionStatus('Connecting...', 'pending');
    if (els.injectOverlay) els.injectOverlay.classList.add('visible');
    if (els.injectStatus) els.injectStatus.textContent = 'Initializing...';

    if (window.zilkov && window.zilkov.injectDLL) {
        window.zilkov.injectDLL({});
    }
}

function openModdedClient() {
    if (window.zilkov && window.zilkov.openModdedClient) {
        window.zilkov.openModdedClient();
    }
}

function setActiveNav(activeId) {
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    const active = document.getElementById(activeId);
    if (active) active.classList.add('active');
}

// ============================================
// SCRIPT HUB
// ============================================
function openScriptHub() {
    if (els.scriptHubOverlay) els.scriptHubOverlay.classList.add('visible');
    renderScriptHub();
}

function closeScriptHub() {
    if (els.scriptHubOverlay) els.scriptHubOverlay.classList.remove('visible');
    if (els.scriptHubSearch) els.scriptHubSearch.value = '';
    if (els.scriptHubList) els.scriptHubList.innerHTML = '';
}

async function renderScriptHub() {
    if (!els.scriptHubList) return;
    els.scriptHubList.innerHTML = '<div class="script-hub-loading">Caricamento script...</div>';

    try {
        const scripts = await searchScripts('');
        els.scriptHubList.innerHTML = '';
        if (scripts.length === 0) {
            els.scriptHubList.innerHTML = '<div class="script-hub-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg><p>Nessuno script trovato</p></div>';
            return;
        }
        scripts.forEach(script => {
            const item = document.createElement('div');
            item.className = 'script-hub-item';
            const thumbUrl = script.thumbnail || script.image || script.thumb || script.thumbnailUrl || script.preview;
            const thumbHtml = thumbUrl
                ? `<div class="script-hub-thumb"><img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(script.title || 'Script')}"></div>`
                : `<div class="script-hub-thumb"><div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:var(--fg-dim);font-size:10px;">?</div></div>`;
            item.innerHTML = `
                ${thumbHtml}
                <div class="script-hub-info">
                    <div class="script-hub-name">${escapeHtml(script.title || 'Script senza nome')}</div>
                    <div class="script-hub-desc">${escapeHtml(script.source || 'Script hub')}</div>
                </div>
                <div class="script-hub-actions">
                    <button class="script-hub-btn">Carica</button>
                    <button class="script-hub-btn primary">Esegui</button>
                </div>
            `;
            const btns = item.querySelectorAll('.script-hub-btn');
            btns[0].onclick = () => loadScriptToEditorFromHub(script.script || '', script.title || 'Script');
            btns[1].onclick = () => executeScriptFromHub(script.script || '');
            els.scriptHubList.appendChild(item);
        });
    } catch (err) {
        els.scriptHubList.innerHTML = '<div class="script-hub-empty">Errore nel caricamento script</div>';
    }
}

function loadScriptToEditorFromHub(script, title) {
    if (!els.codeEditor || !script) return;
    els.codeEditor.value = script;
    updateLineNumbers();
    saveCurrentTabContent();
    markDirty();
    updateStatus();
    closeScriptHub();
    showToast(`Caricato: ${title}`, 'success');
}

function executeScriptFromHub(script) {
    if (!state.connected) {
        showToast('Non connesso. Premi Attach prima.', 'warning');
        return;
    }
    logTerminal(`Esecuzione script dall'hub...`, 'info');
    if (window.zilkov && window.zilkov.executeScript) {
        window.zilkov.executeScript(script);
    }
    closeScriptHub();
    showToast('Script eseguito', 'success');
}

// ============================================
// SIDE PANEL
// ============================================
function toggleSidePanel() {
    state.panelCollapsed = !state.panelCollapsed;
    if (els.sidePanel) els.sidePanel.classList.toggle('collapsed', state.panelCollapsed);
    if (els.panelToggle) els.panelToggle.classList.toggle('collapsed', state.panelCollapsed);
}

// ============================================
// SCRIPT HUB - Fetch from external sites
// ============================================
const SCRIPT_SOURCES = [
    { name: 'ScriptBlox', url: 'https://scriptblox.com/api/script/search?q={query}&max=20', parser: parseScriptBlox },
    { name: 'RScripts', url: 'https://rscripts.net/api/scripts?search={query}', parser: parseRScripts },
    { name: 'RblxScripts', url: 'https://www.rblxscripts.net/api/search?q={query}', parser: parseRblxScripts },
];

async function searchScripts(query) {
    if (!query.trim()) return [];
    const allScripts = [];
    for (const source of SCRIPT_SOURCES) {
        try {
            const url = source.url.replace('{query}', encodeURIComponent(query));
            const resp = await fetch(url, { headers: { 'Accept': 'application/json' } });
            if (!resp.ok) continue;
            const data = await resp.json();
            const scripts = source.parser(data, query);
            scripts.forEach(s => s.source = source.name);
            allScripts.push(...scripts);
        } catch (e) {
            console.warn(`Failed to fetch from ${source.name}:`, e);
        }
    }
    return allScripts.slice(0, 50);
}

function parseScriptBlox(data, query) {
    if (!data.result?.scripts) return [];
    return data.result.scripts.map(s => ({
        title: s.title,
        game: s.game?.name || 'Universal',
        script: s.script,
        author: s.owner?.username,
        verified: s.isVerified,
    }));
}

function parseRScripts(data, query) {
    if (!Array.isArray(data)) return [];
    return data.map(s => ({
        title: s.title || s.name,
        game: s.game || 'Universal',
        script: s.script || s.content,
        author: s.author,
    }));
}

function parseRblxScripts(data, query) {
    if (!data.scripts) return [];
    return data.scripts.map(s => ({
        title: s.title,
        game: s.game,
        script: s.content,
        author: s.author,
    }));
}

// Featured/Popular scripts (shown when search is empty)
const FEATURED_SCRIPTS = [
    { title: 'Infinite Yield FE', game: 'Universal', description: 'Admin commands, fly, noclip, ESP, teleport', verified: true },
    { title: 'DEX Explorer', game: 'Universal', description: 'Explorer, properties viewer, remote spy', verified: true },
    { title: 'Hydroxide', game: 'Universal', description: 'Remote spy, upvalue scanner, constant dumper', verified: true },
    { title: 'Simple Spy', game: 'Universal', description: 'Lightweight remote spy with args logging', verified: true },
    { title: 'Orca', game: 'Universal', description: 'Modern UI, executor, scripts hub, settings', verified: true },
    { title: 'CMD-X', game: 'Universal', description: 'Command bar, scripts, plugins, customization', verified: true },
    { title: 'Blox Fruits - Auto Farm', game: 'Blox Fruits', description: 'Auto farm, auto quest, fruit finder, raid', verified: false },
    { title: 'Pet Simulator X - Dupe', game: 'Pet Simulator X', description: 'Pet duping, auto hatch, auto farm', verified: false },
    { title: 'Arsenal - Aimbot/ESP', game: 'Arsenal', description: 'Silent aim, ESP, triggerbot, gun mods', verified: false },
    { title: 'Da Hood - Lock/ESP', game: 'Da Hood', description: 'Cam lock, ESP, silent aim, anti stomp', verified: false },
    { title: 'BedWars - Vape', game: 'BedWars', description: 'Scaffold, kill aura, auto bridge, fly', verified: false },
    { title: 'Murder Mystery 2 - ESP', game: 'Murder Mystery 2', description: 'Sheriff/murder ESP, auto gun, coin farm', verified: false },
];

async function renderScriptSearch(query) {
    if (!els.scriptList) return;
    
    // Show featured scripts when no search query
    if (!query.trim()) {
        renderFeaturedScripts();
        return;
    }
    
    els.scriptList.innerHTML = '<div class="loading-scripts"><p>Searching...</p></div>';
    const scripts = await searchScripts(query);
    if (scripts.length === 0) {
        els.scriptList.innerHTML = '<div class="empty-hub"><p>No scripts found</p></div>';
        return;
    }
    renderScriptList(scripts, true);
}

function renderFeaturedScripts() {
    if (!els.scriptList) return;
    els.scriptList.innerHTML = '';
    
    // Featured header
    const header = document.createElement('div');
    header.className = 'featured-header';
    header.innerHTML = `
        <span class="featured-title">Featured Scripts</span>
        <span class="featured-subtitle">Popular scripts</span>
    `;
    els.scriptList.appendChild(header);
    
    // Featured list
    const list = document.createElement('div');
    list.className = 'featured-list';
    
    FEATURED_SCRIPTS.forEach(s => {
        const div = document.createElement('div');
        div.className = 'script-item featured';
        div.innerHTML = `
            <div class="script-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg></div>
            <div class="script-info">
                <div class="script-name">${escapeHtml(s.title)}</div>
                <div class="script-desc">${escapeHtml(s.description)}</div>
                <div class="script-meta">${escapeHtml(s.game)}${s.verified ? ' · <span class="verified-badge">✓ Verified</span>' : ''}</div>
            </div>
            <button class="script-exec" title="Execute"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg></button>
            <button class="script-preview" title="Preview"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button>
        `;
        
        div.querySelector('.script-exec').onclick = (e) => {
            e.stopPropagation();
            executeFeaturedScript(s);
        };
        div.querySelector('.script-preview').onclick = (e) => {
            e.stopPropagation();
            previewFeaturedScript(s);
        };
        div.onclick = () => loadFeaturedScript(s);
        list.appendChild(div);
    });
    
    els.scriptList.appendChild(list);
}

function renderScriptList(scripts, isSearch) {
    if (!els.scriptList) return;
    els.scriptList.innerHTML = '';
    
    if (isSearch) {
        const header = document.createElement('div');
        header.className = 'search-results-header';
        header.innerHTML = `<span class="search-title">Results (${scripts.length})</span>`;
        els.scriptList.appendChild(header);
    }
    
    const list = document.createElement('div');
    list.className = 'script-list-container';
    
    scripts.forEach(s => {
        const div = document.createElement('div');
        div.className = 'script-item';
        div.innerHTML = `
            <div class="script-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg></div>
            <div class="script-info">
                <div class="script-name" title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</div>
                <div class="script-desc">${s.description ? escapeHtml(s.description) : ''}</div>
                <div class="script-meta">${escapeHtml(s.game)} · ${s.source}${s.verified ? ' · <span class="verified-badge">✓ Verified</span>' : ''}</div>
            </div>
            <button class="script-exec" title="Execute"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg></button>
            <button class="script-preview" title="Preview"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button>
        `;
        
        div.querySelector('.script-exec').onclick = (e) => {
            e.stopPropagation();
            executeExternalScript(s);
        };
        div.querySelector('.script-preview').onclick = (e) => {
            e.stopPropagation();
            previewScript(s);
        };
        div.onclick = () => loadScriptToEditor(s);
        list.appendChild(div);
    });
    
    els.scriptList.appendChild(list);
}

// Featured script actions
function executeFeaturedScript(s) {
    if (!state.connected) { showToast('Not connected. Press Attach first.', 'warning'); return; }
    showToast(`Featured script: ${s.title} (connect to API for full script)`, 'info');
    // In real implementation, fetch full script from API
}

function previewFeaturedScript(s) {
    showToast(`${s.title}: ${s.description}`, 'info');
}

function loadFeaturedScript(s) {
    showToast(`Loading ${s.title}... (connect to API for full script)`, 'info');
}

// Search script actions
function executeExternalScript(script) {
    if (!state.connected) { showToast('Not connected. Press Attach first.', 'warning'); return; }
    if (!script.script) { showToast('No script content', 'error'); return; }
    logConsole(`Executing ${script.title}...`, 'info');
    if (window.zilkov && window.zilkov.executeScript) {
        window.zilkov.executeScript(script.script);
    }
    showToast(`Executed: ${script.title}`, 'success');
}

function previewScript(script) {
    if (script.script) {
        const preview = script.script.length > 500 ? script.script.slice(0, 500) + '...' : script.script;
        showToast(`Preview:\n${preview}`, 'info');
    }
}

function loadScriptToEditor(script) {
    if (!els.codeEditor) return;
    if (!script.script) { showToast('No script content', 'error'); return; }
    els.codeEditor.value = script.script;
    updateLineNumbers();
    saveCurrentTabContent();
    const tab = state.tabs.find(t => t.id === state.activeTabId);
    if (tab) tab.name = script.title.length > 30 ? script.title.slice(0, 30) + '…' : script.title;
    renderTabs();
    showToast(`Loaded: ${script.title}`, 'info');
}

function executeExternalScript(script) {
    if (!state.connected) { showToast('Not connected. Press Attach first.', 'warning'); return; }
    if (!script.script) { showToast('No script content', 'error'); return; }
    logConsole(`Executing ${script.title}...`, 'info');
    if (window.zilkov && window.zilkov.executeScript) {
        window.zilkov.executeScript(script.script);
    }
    showToast(`Executed: ${script.title}`, 'success');
}

function loadScriptToEditor(script) {
    if (!els.codeEditor) return;
    if (!script.script) { showToast('No script content', 'error'); return; }
    els.codeEditor.value = script.script;
    updateLineNumbers();
    saveCurrentTabContent();
    markDirty();
    const tab = state.tabs.find(t => t.id === state.activeTabId);
    if (tab) tab.name = script.title.length > 20 ? script.title.slice(0, 20) + '…' : script.title;
    renderTabs();
    updateStatus();
    showToast(`Loaded: ${script.title}`, 'info');
}

// Debounced search
const debouncedSearch = debounce((q) => renderScriptSearch(q), 300);

// ============================================
// WINDOW CONTROLS
// ============================================
function setupWindowControls() {
    if (els.minBtn) els.minBtn.onclick = () => { if (window.zilkov && window.zilkov.minimize) window.zilkov.minimize(); };
    if (els.maxBtn) els.maxBtn.onclick = () => { if (window.zilkov && window.zilkov.maximize) window.zilkov.maximize(); };
    if (els.closeBtn) els.closeBtn.onclick = () => { if (window.zilkov && window.zilkov.close) window.zilkov.close(); };
}

// ============================================
// IPC HANDLERS
// ============================================
function setupIpc() {
    if (!window.zilkov) return;
    window.zilkov.onDllConnected((v) => {
        state.connected = true;
        state.injecting = false;
        if (els.injectOverlay) els.injectOverlay.classList.remove('visible');
        if (els.attachBtn) els.attachBtn.classList.add('active');
        setConnectionStatus('Connected', 'online');
        logConsole(`Connected to DLL v${v}`, 'success');
        showToast('Injection successful', 'success');
    });
    window.zilkov.onDllDisconnected(() => {
        state.connected = false;
        state.injecting = false;
        if (els.injectOverlay) els.injectOverlay.classList.remove('visible');
        if (els.attachBtn) els.attachBtn.classList.remove('active');
        setConnectionStatus('No instance', '');
        logConsole('Disconnected', 'error');
        showToast('Disconnected from Roblox', 'info');
    });
    window.zilkov.onDllLog((m) => logConsole(`[DLL] ${m}`, 'info'));
    window.zilkov.onDllError((m) => logConsole(`[DLL Error] ${m}`, 'error'));
    window.zilkov.onExecuteResult((r) => {
        if (r.success) {
            logConsole(`Success: ${r.message || 'Executed'}`, 'success');
            showToast('Script executed', 'success');
        } else {
            logConsole(`Error: ${r.message || 'Failed'}`, 'error');
            showToast('Execution failed', 'error');
            showNotification('Execution Failed', r.message || 'Roblox is not connected.', 'error');
        }
    });
    window.zilkov.onInjectProgress((data) => {
        if (els.injectStatus && data.message) els.injectStatus.textContent = data.message;
    });
    window.zilkov.onInjectComplete((success) => {
        state.injecting = false;
        if (success) {
            setTimeout(() => {
                if (!state.connected && els.injectOverlay && els.injectOverlay.classList.contains('visible')) {
                    if (els.injectStatus) els.injectStatus.textContent = 'Mapped but execution blocked by anti-cheat (Byfron)';
                    showToast('DLL mapped but execution blocked by kernel anti-cheat', 'error');
                    logConsole('Warning: DLL mapped but thread execution blocked by kernel anti-cheat', 'error');
                }
            }, 5000);
            // Success notification
            showNotification('Injection Successful', 'Roblox process injected successfully. Ready to execute scripts.', 'success');
        } else {
            if (els.injectOverlay) els.injectOverlay.classList.remove('visible');
            if (els.injectStatus) els.injectStatus.textContent = 'Injection failed';
            setConnectionStatus('No instance', '');
            // Failure notification
            showNotification('Injection Failed', 'Failed to inject into Roblox process. Make sure Roblox is running.', 'error');
            logConsole('Injection failed: Roblox process not found', 'error');
        }
    });
}

// ============================================
// KEYBOARD SHORTCUTS
// ============================================
function setupShortcuts() {
    document.addEventListener('keydown', (e) => {
        // Ignore if typing in input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.code === 'F5') { e.preventDefault(); attachInject(); }
        else if (e.code === 'F6') { e.preventDefault(); executeScript(); }
        else if (e.code === 'F7') { e.preventDefault(); clearEditor(); }
        else if (e.code === 'KeyO' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); loadFile(); }
        else if (e.code === 'KeyS' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveFile(); }
        else if (e.code === 'KeyR' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openModdedClient(); }
    });
}

// ============================================
// AUTO-INJECT TOGGLE
// ============================================
function setupAutoInject() {
    if (els.autoInjectToggle) {
        els.autoInjectToggle.onclick = () => {
            state.autoInject = !state.autoInject;
            els.autoInjectToggle.classList.toggle('active', state.autoInject);
            showToast(state.autoInject ? 'Auto-Inject enabled' : 'Auto-Inject disabled', 'info');
        };
    }
}

// ============================================
// INIT
// ============================================
async function init() {
    cacheElements();
    console.log('[Renderer] cacheElements done');

    // Tabs
    if (els.addTab) els.addTab.onclick = newTab;
    renderTabs();

    // Editor
    if (els.codeEditor) {
        const active = state.tabs.find((t) => t.id === state.activeTabId);
        if (active) els.codeEditor.value = active.content;
        els.codeEditor.addEventListener('input', () => {
            updateLineNumbers();
            saveCurrentTabContent();
            markDirty();
            updateStatus();
        });
        ['click', 'keyup', 'select'].forEach((evt) => {
            els.codeEditor.addEventListener(evt, updateStatus);
        });
        els.codeEditor.addEventListener('scroll', () => {
            if (els.lineNumbers) els.lineNumbers.scrollTop = els.codeEditor.scrollTop;
        });
    }
    updateLineNumbers();
    updateStatus();

    // Footer buttons
    if (els.runBtn) els.runBtn.onclick = executeScript;
    if (els.clearBtn) els.clearBtn.onclick = clearEditor;
    if (els.openBtn) els.openBtn.onclick = loadFile;
    if (els.saveBtn) els.saveBtn.onclick = saveFile;

    // Attach
    if (els.attachBtn) els.attachBtn.onclick = attachInject;
    if (els.openModdedBtn) els.openModdedBtn.onclick = openModdedClient;
    if (els.scriptHubBtn) els.scriptHubBtn.onclick = openScriptHub;

    // Top nav
    if (els.navHome) els.navHome.onclick = () => { setActiveNav('navHome'); closeScriptHub(); };
    if (els.navEditor) els.navEditor.onclick = () => { setActiveNav('navEditor'); closeScriptHub(); };
    if (els.navScriptHub) els.navScriptHub.onclick = () => { setActiveNav('navScriptHub'); openScriptHub(); };
    if (els.navConsole) els.navConsole.onclick = () => { setActiveNav('navConsole'); closeScriptHub(); };
    if (els.navProfile) els.navProfile.onclick = () => { setActiveNav('navProfile'); closeScriptHub(); };
    if (els.navSettings) els.navSettings.onclick = () => { setActiveNav('navSettings'); closeScriptHub(); };

    // Script Hub close on backdrop or X
    if (els.scriptHubBackdrop) els.scriptHubBackdrop.onclick = closeScriptHub;
    if (els.scriptHubClose) els.scriptHubClose.onclick = closeScriptHub;

    // Side panel
    if (els.panelToggle) els.panelToggle.onclick = toggleSidePanel;
    if (els.panelSearch) els.panelSearch.oninput = (e) => debouncedSearch(e.target.value);
    renderScriptSearch('');

    // Window controls
    setupWindowControls();

    // IPC
    setupIpc();

    // Shortcuts
    setupShortcuts();

    // Auto-inject toggle
    setupAutoInject();

    // Terminal
    setupTerminal();

    // File input
    if (els.fileLoadInput) {
        els.fileLoadInput.onchange = (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (evt) => {
                    els.codeEditor.value = evt.target.result;
                    updateLineNumbers();
                    saveCurrentTabContent();
                    markDirty();
                    updateStatus();
                    showToast(`Loaded ${file.name}`, 'success');
                };
                reader.readAsText(file);
            }
            e.target.value = '';
        };
    }

    logConsole('Zilkov Executor v8.0.0 initialized', 'info');
    logConsole('Open-source Lua executor | partial UNC coverage', 'info');
    logConsole('Press Attach (F5) to connect', 'dim');
    logConsole('Shortcuts: F5=Attach, F6=Execute, F7=Clear, Ctrl+O=Open, Ctrl+S=Save', 'dim');

    if (window.zilkov && window.zilkov.removeAllListeners) {
        window.zilkov.removeAllListeners('renderer-ready');
    }
}

init().catch(err => { console.error('Init failed:', err); showToast('Init failed: ' + err.message, 'error'); });

window.zilkovDebug = { state, logConsole, showToast, executeScript, searchScripts };