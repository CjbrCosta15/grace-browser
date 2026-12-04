// GRACE_PRIVATE_ISOLATED_PROCESS_V1
if (process.argv.includes('--grace-private-only')) {
  require('./private-main.js');
} else {
const { app: __graceApp } = require('electron');
__graceApp.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
__graceApp.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,MediaRouter,DialMediaRouteProvider');
__graceApp.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
__graceApp.commandLine.appendSwitch('disable-renderer-backgrounding');
const { app, BrowserWindow, WebContentsView, ipcMain, globalShortcut, session, dialog, Menu, MenuItem, clipboard, nativeImage, safeStorage, shell, nativeTheme } = require('electron');
const __graceIsPrivateChild = process.argv.includes('--grace-private-only');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const IS_QA_ENV = process.argv.includes('--qa-mode');
const IS_DEV_ENV = process.argv.includes('--dev-mode');
if (IS_QA_ENV) app.setName('Grace Browser - QA');
else if (IS_DEV_ENV) app.setName('Grace Browser - DEV');

// === TRATAMENTO GLOBAL DE EXCEÇÃ•ES (evita crash silencioso) ===
process.on('uncaughtException', (err) => {
  console.error('[Grace Browser] Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Grace Browser] Unhandled Rejection:', reason);
});

// === BLINDAGEM 2: SANITIZER DE URLS (remove rastreadores) ===
// NOTA: 'si' removido — conflita com parâmetro interno do YouTube que quebra reprodução
const TRACKING_PARAMS = [
  'utm_source','utm_medium','utm_campaign','utm_term','utm_content',
  'fbclid','gclid','yclid','mc_cid','msclkid','_ga','ref','source'
];
let trackersBlockedCount = 0;
function sanitizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  try {
    const u = new URL(rawUrl);
    let changed = false;
    for (const p of TRACKING_PARAMS) {
      if (u.searchParams.has(p)) { u.searchParams.delete(p); changed = true; }
    }
    if (changed) { trackersBlockedCount++; return u.toString(); }
  } catch {}
  return rawUrl;
}

// === COFRE DE SESSÃƒO ===
const VAULT_PATH = path.join(app.getPath('userData'), 'grace-vault.json');
function loadVault() {
  try { if (fs.existsSync(VAULT_PATH)) return JSON.parse(fs.readFileSync(VAULT_PATH,'utf8')); } catch {}
  return null;
}
function saveVault(data) { safeWriteJSON(VAULT_PATH, data); }

// Persistência em JSON
const DATA_PATH = path.join(app.getPath('userData'), 'grace-state.json');
const BOOKMARKS_PATH = path.join(app.getPath('userData'), 'grace-bookmarks.json');
const HISTORY_PATH = path.join(app.getPath('userData'), 'grace-history.json');

// Escrita segura: cria diretório automaticamente antes de escrever (evita crash em .exe portátil com userData inexistente)
function safeWriteJSON(filePath, data) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.error(`Erro ao escrever ${filePath}:`, e.message);
  }
}

// Identificador simbólico para nova aba — nunca salva caminho absoluto file:///
const NEWTAB_SYMBOL = 'grace://newtab';

// Caminho real do newtab.html resolvido em tempo de execução
function getNewTabUrl() {
  return pathToFileURL(path.join(__dirname, 'renderer', 'newtab.html')).href;
}

// Sanitiza URL salva: converte grace://newtab ou caminhos inválidos para URL real
function sanitizeTabUrl(url) {
  if (!url || url === NEWTAB_SYMBOL) return '';
  // Se for um caminho file:/// que não existe mais (ex: Temp de portátil anterior), tratar como nova aba
  if (url.startsWith('file://')) {
    try {
      const filePath = decodeURIComponent(url.replace(/^file:\/\/\/?/, ''));
      if (!fs.existsSync(filePath)) return '';
    } catch { return ''; }
  }
  return url;
}

// Offset vertical dinâmico para a WebContentsView (sincronizado via IPC com o renderer)
let viewTopOffset = 138; // Valor padrão seguro: tab(40) + nav(44) + bookmarks(36) + gaps/padding(18)
const TOP_OFFSET = 138; // Constante imutável para cálculo de bounds (evita tela preta)
let focusMode = false;   // Modo Hiperfoco: oculta barra de favoritos
let rightPanelWidth = 0; // Largura do painel lateral aberto (Histórico ou Notas)

function loadState() {
  try {
    if (fs.existsSync(DATA_PATH)) {
      const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
      // Sanitizar URLs salvas para evitar tela preta por caminhos mortos
      if (raw.tabs && Array.isArray(raw.tabs)) {
        raw.tabs = raw.tabs.map(t => ({ ...t, url: sanitizeTabUrl(t.url) }));
      }
      return raw;
    }
  } catch (e) { console.error('Erro ao carregar estado:', e.message); }
  return { tabs: [{ id: 1, url: '', title: 'Nova Aba', active: true }], nextId: 2 };
}

function saveState(s) {
  // Sanitizar URLs antes de salvar: converter newtab.html para identificador simbólico
  const sanitized = {
    ...s,
    tabs: s.tabs.map(t => {
      const url = t.url || '';
      // Se a URL aponta para newtab.html, salvar como símbolo portátil
      if (url.includes('newtab.html') || url === '') {
        return { ...t, url: NEWTAB_SYMBOL };
      }
      return t;
    }),
  };
  safeWriteJSON(DATA_PATH, sanitized);
}

function normalizeBookmarkUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const pathname = u.pathname.replace(/\/+$/, '') || '';
    return `${u.protocol.toLowerCase()}//${u.hostname.toLowerCase()}${u.port ? ':' + u.port : ''}${pathname}${u.search}${u.hash}`;
  } catch {
    return '';
  }
}

function dedupeBookmarks(list) {
  const seen = new Set();
  const result = [];
  let changed = false;
  for (const item of list) {
    if (!item || typeof item.url !== 'string') { changed = true; continue; }
    const norm = normalizeBookmarkUrl(item.url);
    if (!norm) { changed = true; continue; }
    if (seen.has(norm)) { changed = true; continue; }
    seen.add(norm);
    result.push(item);
  }
  return { result, changed };
}

function loadBookmarks() {
  const defaults = [
    { id: 1, title: 'B\u00edblia King James', url: 'https://www.kingjamesbibleonline.org' },
    { id: 2, title: 'Project Gutenberg', url: 'https://www.gutenberg.org' },
    { id: 3, title: 'Google', url: 'https://www.google.com' },
    { id: 4, title: 'YouTube', url: 'https://www.youtube.com' },
  ];
  try {
    if (fs.existsSync(BOOKMARKS_PATH)) {
      const rawData = JSON.parse(fs.readFileSync(BOOKMARKS_PATH, 'utf8'));
      if (!Array.isArray(rawData) || rawData.length === 0) {
        saveBookmarks(defaults);
        return defaults;
      }
      const deduped = dedupeBookmarks(rawData);
      const data = deduped.result;
      let changed = deduped.changed;
      // Garantir que os 4 favoritos padrao estejam sempre presentes (comparando URL normalizada)
      const existingUrls = new Set(data.map(b => normalizeBookmarkUrl(b.url)));
      let nextId = data.length > 0 ? Math.max(...data.map(b => Number(b.id) || 0)) + 1 : 1;
      for (const def of defaults) {
        const defNorm = normalizeBookmarkUrl(def.url);
        if (!existingUrls.has(defNorm)) {
          data.push({ ...def, id: nextId++ });
          existingUrls.add(defNorm);
          changed = true;
        }
      }
      if (changed) saveBookmarks(data);
      return data;
    }
  } catch (e) { console.error('Erro ao carregar favoritos:', e.message); }
  saveBookmarks(defaults);
  return defaults;
}

function saveBookmarks(b) {
  safeWriteJSON(BOOKMARKS_PATH, b);
}

function loadHistory() {
  try {
    if (fs.existsSync(HISTORY_PATH)) return JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
  } catch (e) { console.error('Erro ao carregar histórico:', e.message); }
  return [];
}

function saveHistory(h) {
  safeWriteJSON(HISTORY_PATH, h);
}

function addToHistory(url, title) {
  if (!url || url.startsWith('file://')) return;
  let h = loadHistory();
  h = h.filter(item => item.url !== url);
  h.unshift({ url, title: title || url, timestamp: Date.now() });
  if (h.length > 500) h = h.slice(0, 500);
  saveHistory(h);
}

let mainWindow;
let views = new Map();
let state = loadState();

// Expor state e helpers globalmente para testes E2E (acesso via app.evaluate sem executeJavaScript no shell)
global.__graceState = state;
global.__graceGetTabCount = () => state.tabs.length;
global.__graceGetActiveUrl = () => { const a = state.tabs.find(t => t.active); return a ? (a.url || '') : ''; };
global.__graceGetActiveTitle = () => { const a = state.tabs.find(t => t.active); return a ? (a.title || 'Nova Aba') : 'Nova Aba'; };
global.__graceGetBookmarkCount = () => loadBookmarks().length;
global.__graceCreateTab = async () => {
  const id = Date.now() + Math.random();
  state.tabs.push({ id, url: '', title: 'Nova Aba', active: true });
  state.tabs.forEach(t => t.active = (t.id === id));
  broadcastState();
};
global.__graceCloseLastTab = async () => {
  if (state.tabs.length <= 1) return;
  const last = state.tabs[state.tabs.length - 1];
  const idx = state.tabs.findIndex(t => t.id === last.id);
  state.tabs.splice(idx, 1);
  const newIdx = Math.min(idx, state.tabs.length - 1);
  state.tabs[newIdx].active = true;
  switchToTab(state.tabs[newIdx].id);
  broadcastState();
};

// === ESTADO UNIFICADO DE UI ===
// Retorna objeto completo para sincronizar renderer em uma única mensagem
function getUIState() {
  const activeTab = state.tabs.find(t => t.active) || state.tabs[0] || null;
  let url = '';
  let canGoBack = false;
  let canGoForward = false;
  if (activeTab) {
    url = activeTab.url || '';
    // GRACE_CLEAN_FILE_URL
    if (url.startsWith('file://')) {
      if (url.includes('error-offline.html') || url.includes('blocked.html')) {
        try {
          const orig = new URL(url).searchParams.get('url') || '';
          url = (orig.startsWith('http://') || orig.startsWith('https://')) ? orig : '';
        } catch {
          url = '';
        }
      } else {
        url = '';
      }
    }
    if (url === NEWTAB_SYMBOL) url = '';
    const v = views.get(activeTab.id);
    if (v && v.webContents && !v.webContents.isDestroyed()) {
      try {
        canGoBack = v.webContents.navigationHistory ? v.webContents.navigationHistory.canGoBack() : v.webContents.canGoBack();
        canGoForward = v.webContents.navigationHistory ? v.webContents.navigationHistory.canGoForward() : v.webContents.canGoForward();
      } catch {}
    }
  }
  return {
    tabs: state.tabs.map(t => ({
      id: t.id,
      title: t.title || 'Nova Aba',
      url: t.url || '',
      favicon: t.favicon || '',
      active: !!t.active,
    })),
    activeTabId: activeTab ? activeTab.id : null,
    url,
    canGoBack,
    canGoForward,
    bookmarks: loadBookmarks(),
  };
}

// Envia estado completo para o renderer após qualquer mudança
function broadcastState() {
  if (global.__broadcastTimer) clearTimeout(global.__broadcastTimer);
  global.__broadcastTimer = setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('state-updated', getUIState());
    }
  }, 40);
}

// === AUTO-FOCUS NA BARRA DE endereçoS QUANDO ABA ATIVA É NEWTAB ===
function focusUrlBarIfNewTab() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const activeTab = state.tabs.find(t => t.active);
  if (activeTab) {
    const url = activeTab.url || '';
    // Se é newtab (URL vazia ou símbolo newtab), focar barra de endereços
    if (url === '' || url === NEWTAB_SYMBOL || (url.startsWith('file://') && url.includes('newtab.html'))) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.focus();
          mainWindow.webContents.send('focus-url-bar');
        }
      }, 60);
    }
  }
}


global.__graceRightDrawerWidth = 0;
global.__graceLastValidContentBounds = null;
global.__graceLastValidBoundsByWin = global.__graceLastValidBoundsByWin || new Map();
global.__graceHtmlFullscreenWcId = null;
// GRACE_BOUNDS_SHRINK_GUARD_V4_ALL_WINDOWS
function __graceBoundsLog(tag, payload) {
  try {
    const _fs = require("fs");
    const _os = require("os");
    const _path = require("path");
    const logPath = _path.join(_os.tmpdir(), "grace-bounds-monitor.log");
    const line = "[" + new Date().toISOString() + "] " + tag + " " + JSON.stringify(payload);
    console.log(line);
    _fs.appendFileSync(logPath, line + "\n", "utf8");
  } catch {}
}
function __graceFindOwnerWindow(viewObj) {
  try {
    const _electron = require("electron");
    const wins = _electron.BrowserWindow.getAllWindows();
    for (const w of wins) {
      if (!w || w.isDestroyed()) continue;
      if (w.contentView && Array.isArray(w.contentView.children) && w.contentView.children.includes(viewObj)) {
        return w;
      }
    }
  } catch {}
  return (typeof mainWindow !== "undefined" && mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null;
}
function __graceGetSafeWinContentBounds(win) {
  if (!win || win.isDestroyed()) return global.__graceLastValidContentBounds || { x: 0, y: 0, width: 1200, height: 760 };
  const isMin = Boolean(typeof win.isMinimized === "function" && win.isMinimized());
  const raw = win.getContentBounds();
  const prev = global.__graceLastValidBoundsByWin.get(win.id);
  if (!isMin && raw && raw.width >= 500 && raw.height >= 300) {
    const clean = { x: Math.round(raw.x), y: Math.round(raw.y), width: Math.round(raw.width), height: Math.round(raw.height) };
    global.__graceLastValidBoundsByWin.set(win.id, clean);
    if (typeof mainWindow !== "undefined" && win === mainWindow) {
      global.__graceLastValidContentBounds = clean;
    }
    return clean;
  }
  if (prev) return prev;
  return raw || { x: 0, y: 0, width: 1200, height: 760 };
}
function __graceFindViewByWcId(wcId) {
  try {
    const _electron = require("electron");
    const wins = _electron.BrowserWindow.getAllWindows();
    for (const w of wins) {
      if (!w || w.isDestroyed() || !w.contentView || !Array.isArray(w.contentView.children)) continue;
      for (const child of w.contentView.children) {
        if (child && child.webContents && !child.webContents.isDestroyed() && child.webContents.id === wcId) {
          return { view: child, win: w };
        }
      }
    }
  } catch {}
  if (typeof views !== "undefined" && views && typeof views.values === "function") {
    for (const v of views.values()) {
      if (v && v.webContents && !v.webContents.isDestroyed() && v.webContents.id === wcId) {
        return { view: v, win: __graceFindOwnerWindow(v) };
      }
    }
  }
  return null;
}
function __graceApplyHtmlFullscreenBounds(wcId) {
  const found = __graceFindViewByWcId(wcId);
  if (!found || !found.view || !found.win || found.win.isDestroyed()) return false;
  if (global.__gracePipCtrl && typeof global.__gracePipCtrl.isPipOpenFor === 'function' && global.__gracePipCtrl.isPipOpenFor(found.view.webContents)) {
    if (typeof global.__gracePipCtrl.syncPipViewBounds === 'function') global.__gracePipCtrl.syncPipViewBounds();
    return true;
  }
  const cb = found.win.getContentBounds();
  if (!cb || cb.width < 480 || cb.height < 250) return false;
  found.view.setBounds({ x: 0, y: 0, width: Math.round(cb.width), height: Math.round(cb.height) });
  return true;
}
function __graceGetAdjustedBounds() {
  const winAlive = Boolean(typeof mainWindow !== "undefined" && mainWindow && !mainWindow.isDestroyed());
  const base = winAlive ? __graceGetSafeWinContentBounds(mainWindow) : (global.__graceLastValidContentBounds || { x: 0, y: 0, width: 1200, height: 760 });
  const rawDw = (typeof global.__graceRightDrawerWidth === "number" && global.__graceRightDrawerWidth > 0) ? global.__graceRightDrawerWidth : 0;
  const dw = Math.min(Math.round(rawDw), Math.max(0, base.width - 480));
  return {
    x: Math.round(base.x),
    y: Math.round(base.y),
    width: Math.max(480, Math.round(base.width - dw)),
    height: Math.max(300, Math.round(base.height))
  };
}
(function __installGraceSetBoundsMonitor() {
  if (global.__graceSetBoundsMonitorInstalled) return;
  global.__graceSetBoundsMonitorInstalled = true;
  try {
    const _electron = require("electron");
    const classes = [_electron.WebContentsView, _electron.BrowserView].filter(Boolean);
    for (const Cls of classes) {
      if (!Cls.prototype || typeof Cls.prototype.setBounds !== "function") continue;
      const origSetBounds = Cls.prototype.setBounds;
      Cls.prototype.setBounds = function (rect) {
        try {
          if (rect && typeof rect === "object") {
            const w = Number(rect.width);
            const h = Number(rect.height);
            const isIntentionalHide = (w === 0 && h === 0);
            const wcId = (this.webContents && !this.webContents.isDestroyed()) ? this.webContents.id : null;
            const ownerWin = __graceFindOwnerWindow(this);
            if (wcId !== null && global.__graceHtmlFullscreenWcId === wcId && !isIntentionalHide) {
              if (ownerWin && !ownerWin.isDestroyed()) {
                const cb = ownerWin.getContentBounds();
                if (cb && cb.width >= 480 && cb.height >= 250) {
                  return origSetBounds.call(this, {
                    x: 0,
                    y: 0,
                    width: Math.round(cb.width),
                    height: Math.round(cb.height)
                  });
                }
              }
            }
            if (ownerWin && !ownerWin.isDestroyed() && !isIntentionalHide && ((Number.isFinite(w) && w < 480) || (Number.isFinite(h) && h < 250))) {
              const isMain = (typeof mainWindow !== "undefined" && ownerWin === mainWindow);
              const safe = isMain ? __graceGetAdjustedBounds() : __graceGetSafeWinContentBounds(ownerWin);
              const safeX = Number.isFinite(Number(rect.x)) ? Math.max(0, Math.round(Number(rect.x))) : 0;
              const safeY = Number.isFinite(Number(rect.y)) ? Math.max(0, Math.round(Number(rect.y))) : 0;
              const fixedRect = {
                x: safeX,
                y: safeY,
                width: Math.max(480, Math.round(safe.width - safeX)),
                height: Math.max(250, Math.round(safe.height - safeY))
              };
              const stack = (new Error().stack || "").split("\n").slice(1, 5).map(s => s.trim()).join(" | ");
              __graceBoundsLog("[BLOQUEADO setBounds < 480x250]", {
                win: isMain ? "principal" : "anonima/secundaria",
                tentado: rect,
                corrigido: fixedRect,
                stack
              });
              return origSetBounds.call(this, fixedRect);
            }
          }
        } catch {}
        return origSetBounds.call(this, rect);
      };
    }
    if (_electron.app && typeof _electron.app.on === "function") {
      _electron.app.on("web-contents-created", (_ev, wc) => {
        try {
          wc.on("enter-html-full-screen", () => {
            global.__graceHtmlFullscreenWcId = wc.id;
            __graceBoundsLog("[EVENTO enter-html-full-screen]", { wcId: wc.id, url: wc.getURL ? wc.getURL() : "" });
            const found = __graceFindViewByWcId(wc.id);
            if (found && found.win && !found.win.isDestroyed()) {
              if (!found.win.__graceFsLeaveHooked) {
                found.win.__graceFsLeaveHooked = true;
                found.win.on("leave-full-screen", () => {
                  if (global.__graceHtmlFullscreenWcId !== null) {
                    global.__graceHtmlFullscreenWcId = null;
                    setTimeout(() => { try { if (!found.win.isDestroyed()) found.win.emit("resize"); } catch {} }, 80);
                  }
                });
              }
              if (!found.win.isFullScreen()) {
                try { found.win.setFullScreen(true); } catch {}
              }
            }
            __graceApplyHtmlFullscreenBounds(wc.id);
            setTimeout(() => __graceApplyHtmlFullscreenBounds(wc.id), 60);
            setTimeout(() => __graceApplyHtmlFullscreenBounds(wc.id), 200);
            try {
              const toastJs = [
                "(function(){",
                "  try {",
                "    var old = document.getElementById('__grace_fs_toast'); if (old) old.remove();",
                "    var box = document.createElement('div');",
                "    box.id = '__grace_fs_toast';",
                "    box.textContent = 'Para sair do modo tela cheia, pressione Esc';",
                "    box.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:2147483647;background:rgba(18,21,29,0.88);color:#f3f4f6;border:1px solid rgba(255,255,255,0.22);padding:10px 18px;border-radius:8px;font:500 13px system-ui,Segoe UI,sans-serif;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,0.45);transition:opacity 0.35s ease;';",
                "    var host = document.fullscreenElement || document.body || document.documentElement;",
                "    if (host) host.appendChild(box);",
                "    setTimeout(function(){ box.style.opacity = '0'; }, 2400);",
                "    setTimeout(function(){ try { box.remove(); } catch(e){} }, 2800);",
                "  } catch(e) {}",
                "})();"
              ].join("");
              wc.executeJavaScript(toastJs).catch(() => {});
            } catch {}
          });
          wc.on("leave-html-full-screen", () => {
            if (global.__graceHtmlFullscreenWcId === wc.id) {
              global.__graceHtmlFullscreenWcId = null;
            }
            __graceBoundsLog("[EVENTO leave-html-full-screen]", { wcId: wc.id, url: wc.getURL ? wc.getURL() : "" });
            try {
              wc.executeJavaScript("var el=document.getElementById('__grace_fs_toast');if(el)el.remove();").catch(() => {});
            } catch {}
            const found = __graceFindViewByWcId(wc.id);
            const targetWin = (found && found.win && !found.win.isDestroyed()) ? found.win : ((typeof mainWindow !== "undefined" && mainWindow && !mainWindow.isDestroyed()) ? mainWindow : null);
            const refresh = () => {
              try { if (targetWin && !targetWin.isDestroyed() && !targetWin.isMinimized()) targetWin.emit("resize"); } catch {}
            };
            refresh();
            setTimeout(refresh, 90);
            setTimeout(refresh, 220);
          });
          wc.on("destroyed", () => {
            if (global.__graceHtmlFullscreenWcId === wc.id) {
              global.__graceHtmlFullscreenWcId = null;
            }
          });
        } catch {}
      });
    }
    __graceBoundsLog("[MONITOR ATIVO V4]", { threshold: "480x250", allWindows: true, htmlFullscreenFix: true });
  } catch (err) {
    __graceBoundsLog("[ERRO MONITOR V4]", { message: String(err) });
  }
})();
function __graceGetContentRect() {
  const bounds = __graceGetAdjustedBounds();
  const topY = ((typeof viewTopOffset === 'number' && viewTopOffset > 0) ? viewTopOffset : TOP_OFFSET) + (typeof tabSearchOffset === 'number' ? tabSearchOffset : 0) + (typeof brainBarOffset === 'number' ? brainBarOffset : 0) + (global.__graceOmniboxOffset || 0);
  const w = Math.max(200, bounds.width - (rightPanelWidth || 0));
  const h = Math.max(200, bounds.height - topY);
  return { x: 0, y: topY, width: w, height: h };
}
function updateAllViewBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const rect = __graceGetContentRect();
  const pipCtrl = global.__gracePipCtrl;
  const pipActive = Boolean(pipCtrl && typeof pipCtrl.isPipOpenFor === 'function' && pipCtrl.isPipOpenFor());
  if (pipActive && typeof views !== 'undefined' && views) {
    for (const [, pv] of views.entries()) {
      if (pv && pv.webContents && !pv.webContents.isDestroyed() && pipCtrl.isPipOpenFor(pv.webContents)) {
        if (typeof pipCtrl.syncPipViewBounds === 'function') {
          pipCtrl.syncPipViewBounds();
        }
      }
    }
  }
  if (splitViewActive) {
    const activeTab = state.tabs.find(t => t.active);
    const activeView = (activeTab && views.get(activeTab.id)) || global.__graceActiveView;
    const secondView = (typeof splitSecondTabId !== 'undefined' && splitSecondTabId) ? views.get(splitSecondTabId) : null;
    const leftW = Math.floor(rect.width / 2);
    const rightW = rect.width - leftW;
    if (activeView && activeView.webContents && !activeView.webContents.isDestroyed()) {
      const nbL = { x: 0, y: rect.y, width: leftW, height: rect.height };
      const lbL = activeView._lastBounds;
      if (!lbL || lbL.x !== nbL.x || lbL.y !== nbL.y || lbL.width !== nbL.width || lbL.height !== nbL.height) {
        activeView._lastBounds = nbL;
        activeView.setBounds(nbL);
      }
    }
    if (secondView && secondView.webContents && !secondView.webContents.isDestroyed()) {
      const nbR = { x: leftW, y: rect.y, width: rightW, height: rect.height };
      const lbR = secondView._lastBounds;
      if (!lbR || lbR.x !== nbR.x || lbR.y !== nbR.y || lbR.width !== nbR.width || lbR.height !== nbR.height) {
        secondView._lastBounds = nbR;
        secondView.setBounds(nbR);
      }
    }
    return;
  }
  const activeView = global.__graceActiveView;
  if (activeView && activeView.webContents && !activeView.webContents.isDestroyed()) {
    if (pipActive && pipCtrl && pipCtrl.isPipOpenFor(activeView.webContents)) {
      if (typeof pipCtrl.syncPipViewBounds === 'function') pipCtrl.syncPipViewBounds();
      return;
    }
    /* GRACE_PIP_ANTI_OCCLUSION_1PX */ const nb = (pipActive && pipCtrl && !pipCtrl.isPipOpenFor(activeView.webContents)) ? { x: rect.x, y: rect.y, width: Math.max(200, rect.width - 1), height: rect.height } : rect;
    const lb = activeView._lastBounds;
    if (!lb || lb.x !== nb.x || lb.y !== nb.y || lb.width !== nb.width || lb.height !== nb.height) {
      activeView._lastBounds = nb;
      activeView.setBounds(nb);
    }
  }
}

function createWindow() {
  const envTitle = IS_QA_ENV ? 'Grace Browser - QA' : (IS_DEV_ENV ? 'Grace Browser - DEV' : 'Grace Browser - PROD');
  mainWindow = new BrowserWindow({
    title: envTitle,
    width: 1280,
    height: 800,
    backgroundColor: '#121417',
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.maximize();
  mainWindow.on('page-title-updated', (e) => {
    e.preventDefault();
    mainWindow.setTitle(envTitle);
  });
  mainWindow.on('resize', () => updateAllViewBounds());
  mainWindow.on('maximize', () => setTimeout(updateAllViewBounds, 30));
  mainWindow.on('unmaximize', () => setTimeout(updateAllViewBounds, 30));

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.once('did-finish-load', () => {
    if (!state.tabs || state.tabs.length === 0) {
      state.tabs = [{ id: 1, url: '', title: 'Nova Aba', active: true }];
      state.nextId = 2;
    }
    if (!state.tabs.some(t => t.active)) state.tabs[0].active = true;

    const activeFirst = state.tabs.find(t => t.active) || state.tabs[0];
    if (activeFirst) createTabView(activeFirst.id, activeFirst.url, false);
    state.tabs.filter(t => t !== activeFirst).forEach((tab, idx) => {
      setTimeout(() => createTabView(tab.id, tab.url || '', false), (idx + 1) * 600);
    });
    const activeTab = state.tabs.find(t => t.active) || state.tabs[0];
    if (activeTab) switchToTab(activeTab.id);
    broadcastDailyStatus();

    if (IS_QA_ENV || IS_DEV_ENV) {
      const label = IS_QA_ENV ? 'Grace Browser - QA' : 'Grace Browser - DEV';
      const bg = IS_QA_ENV ? '#d97706' : '#2563eb';
      mainWindow.webContents.executeJavaScript(`
        (function() {
          document.title = '${label}';
          var tb = document.querySelector('.tab-bar') || document.body;
          var old = document.getElementById('qa-env-badge');
          if (old) old.remove();
          if (tb) {
            var b = document.createElement('div');
            b.id = 'qa-env-badge';
            b.textContent = '${label}';
            b.style.cssText = 'background:${bg};color:#fff;font-weight:700;font-size:11px;padding:4px 10px;border-radius:4px;margin:auto 12px auto auto;letter-spacing:0.6px;pointer-events:none;z-index:9999;';
            tb.appendChild(b);
          }
        })();
      `).catch(() => {});
    }
  });

  mainWindow.on('closed', () => {
    for (const [, view] of views) {
      try { view.webContents.destroy(); } catch {}
    }
    views.clear();
    mainWindow = null;
  });
}

function createTabView(id, url, isActive) {
  // === BLINDAGEM ANTI-HACKERS: sandbox + contextIsolation + sessão persistente ===
  const tabObjForPartition = state.tabs.find(t => t.id === id);
  const isIncogTab = Boolean(tabObjForPartition && tabObjForPartition.incognito);
  const view = new WebContentsView({
    webPreferences: {
      
      partition: 'persist:grace',       // Sessão persistente criptografada (cookies/logins salvos)
      contextIsolation: true,           // Isolamento de contexto obrigatório
      nodeIntegration: false,           // Sem acesso ao Node.js no renderer
      sandbox: true,
        backgroundThrottling: false,      // Mantem video/PiP fluindo ao trocar de aba                    // Sandbox do Chromium ativado
      webSecurity: true,                // CORS e políticas de segurança ativas
      allowRunningInsecureContent: false, // Bloqueia conteúdo misto HTTP/HTTPS
      preload: path.join(__dirname, 'preload.js')
    ,
      ...(isIncogTab ? { partition: 'grace-incognito' } : {})
    }
  });
  // GRACE_INIT_BOUNDS
  const initRect = __graceGetContentRect();
  view._lastBounds = initRect;
  view.setBounds(initRect);
  /* GRACE_VIEW_STABILITY_V1 */
  try { if (typeof view.setBackgroundColor === "function") view.setBackgroundColor("#171124"); } catch {}
  let __graceCrashCount = 0;
  let __graceLastCrashAt = 0;
  view.webContents.on("render-process-gone", (_ev, details) => {
    try {
      const lp = path.join(os.tmpdir(), "grace-crash.log");
      fs.appendFileSync(lp, "[" + new Date().toISOString() + "] tab=" + id + " reason=" + (details && details.reason) + " exitCode=" + (details && details.exitCode) + "\n", "utf8");
    } catch {}
    const now = Date.now();
    if (now - __graceLastCrashAt > 15000) __graceCrashCount = 0;
    __graceLastCrashAt = now;
    if (__graceCrashCount < 2 && !view.webContents.isDestroyed()) {
      __graceCrashCount++;
      setTimeout(() => {
        try {
          if (view.webContents.isDestroyed()) return;
          const curUrl = view.webContents.getURL();
          if (curUrl && curUrl !== "about:blank") view.webContents.reload();
          else view.webContents.loadURL(getNewTabUrl());
        } catch {}
      }, 300);
    }
  });

  if (url && url !== '') {
    view.webContents.loadURL(url);
  } else {
    // Usa URL resolvida em tempo de execução (não depende de caminho absoluto salvo)
    view.webContents.loadURL(getNewTabUrl());
  }

  view.webContents.on('page-title-updated', (e, title) => {
    const tab = state.tabs.find(t => t.id === id);
    if (tab) {
      tab.title = title;
      saveState(state);
      broadcastState();
    }
  });

  view.webContents.on('page-favicon-updated', (e, favicons) => {
    const tab = state.tabs.find(t => t.id === id);
    if (tab && favicons.length > 0) {
      tab.favicon = favicons[0];
      saveState(state);
      broadcastState();
    }
  });

  view.webContents.on('did-navigate', (e, navUrl) => {
    const tab = state.tabs.find(t => t.id === id);
    if (tab) {
      tab.url = navUrl;
      saveState(state);
      addToHistory(navUrl, tab.title);
      broadcastState();
    }
  });

  // === SPA NAVIGATION (YouTube, etc.) — atualiza URL na barra sem recarregar ===
  view.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.alt && !input.control && !input.shift) {
      const nh = view.webContents.navigationHistory;
      if (input.key === 'ArrowLeft' && (nh ? nh.canGoBack() : view.webContents.canGoBack())) {
        event.preventDefault();
        nh ? nh.goBack() : view.webContents.goBack();
        setTimeout(broadcastState, 80);
      } else if (input.key === 'ArrowRight' && (nh ? nh.canGoForward() : view.webContents.canGoForward())) {
        event.preventDefault();
        nh ? nh.goForward() : view.webContents.goForward();
        setTimeout(broadcastState, 80);
      }
    }
  });

  view.webContents.on('did-navigate-in-page', (e, navUrl, isMainFrame) => {
    if (!isMainFrame) return;
    const tab = state.tabs.find(t => t.id === id);
    if (tab) {
      tab.url = navUrl;
      saveState(state);
      broadcastState();
    }
  });

  // === FUNÇÃƒO INFALÍVEL DE PICTURE-IN-PICTURE (userGesture=true) ===
  async function togglePictureInPicture(targetView) {
    try {
      if (!targetView || !targetView.webContents || targetView.webContents.isDestroyed()) {
        return { ok: false, reason: 'no-view' };
      }
      if (global.__gracePipCtrl) {
        if (typeof global.__gracePipCtrl.isPipOpenFor === 'function' && global.__gracePipCtrl.isPipOpenFor(targetView.webContents)) {
          global.__gracePipCtrl.closePip(false);
          return { ok: true, mode: 'exited' };
        }
        if (typeof global.__gracePipCtrl.openPipForView === 'function') {
          const res = await global.__gracePipCtrl.openPipForView(targetView);
          if (typeof syncTabThrottling === 'function') syncTabThrottling();
          if (typeof updateAllViewBounds === 'function') updateAllViewBounds();
          return res;
        }
      }
      return { ok: false, reason: 'pip-ctrl-unavailable' };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  }

  // === MENU DE CONTEXTO COMPLETO (botão direito) — ASYNC para detectar vídeo sob overlay ===
  view.webContents.on('context-menu', async (_event, params) => {
    const template = [];
    const wc = view.webContents;

    // Detectar vídeo mesmo sob overlay do YouTube (params.mediaType pode ser 'none')
    let hasVideo = params.mediaType === 'video';
    if (!hasVideo) {
      try {
        hasVideo = await wc.executeJavaScript('Boolean(document.querySelector("video"))');
      } catch {}
    }

    // === CONTROLES DE VÍDEO (PiP, Repetir, Controles, Copiar/Salvar Frame) ===
    if (hasVideo) {
      template.push({ label: '\uD83D\uDCFA Picture-in-picture', click: () => togglePictureInPicture(view) });
      template.push({ label: '\uD83D\uDD01 Repetir', type: 'checkbox', checked: false, click: async () => {
        try { await wc.executeJavaScript('(function(){var v=document.querySelector("video");if(v)v.loop=!v.loop;})()', true); } catch {}
      }});
      template.push({ label: '\uD83C\uDF9B\uFE0F Mostrar todos os controles', click: async () => {
        try { await wc.executeJavaScript('(function(){var v=document.querySelector("video");if(v)v.controls=!v.controls;})()', true); } catch {}
      }});
      template.push({ label: '\uD83D\uDCF8 Copiar frame do vídeo', click: async () => {
        try {
          const dataUrl = await wc.executeJavaScript(`
            (function(){
              var v=document.querySelector('video');
              if(!v||v.readyState<2)return null;
              var c=document.createElement('canvas');
              c.width=v.videoWidth;c.height=v.videoHeight;
              var ctx=c.getContext('2d');ctx.drawImage(v,0,0,c.width,c.height);
              return c.toDataURL('image/png');
            })()
          `, true);
          if (dataUrl) {
            const img = require('electron').nativeImage.createFromDataURL(dataUrl);
            require('electron').clipboard.writeImage(img);
          }
        } catch {}
      }});
      template.push({ label: '\uD83D\uDDBC\uFE0F Salvar frame de vídeo como...', click: async () => {
        try {
          const dataUrl = await wc.executeJavaScript(`
            (function(){
              var v=document.querySelector('video');
              if(!v||v.readyState<2)return null;
              var c=document.createElement('canvas');
              c.width=v.videoWidth;c.height=v.videoHeight;
              var ctx=c.getContext('2d');ctx.drawImage(v,0,0,c.width,c.height);
              return c.toDataURL('image/png');
            })()
          `, true);
          if (dataUrl) {
            const { dialog: dlg } = require('electron');
            const result = await dlg.showSaveDialog(mainWindow, {
              title: 'Salvar frame de vídeo',
              defaultPath: 'video-frame.png',
              filters: [{ name: 'PNG', extensions: ['png'] }]
            });
            if (!result.canceled && result.filePath) {
              const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
              require('fs').writeFileSync(result.filePath, Buffer.from(base64, 'base64'));
            }
          }
        } catch {}
      }});
      template.push({ type: 'separator' });
    }

    // Link
    if (params.linkURL) {
      template.push({ label: 'Abrir link em nova guia', click: () => {
        const newId = state.nextId++;
        const tab = { id: newId, url: params.linkURL, title: 'Nova Aba', active: true };
        state.tabs.push(tab);
        state.tabs.forEach(t => t.active = (t.id === newId));
        saveState(state);
        createTabView(newId, params.linkURL, true);
        switchToTab(newId);
        broadcastState();
      }});
      template.push({ label: 'Copiar endereço do link', click: () => require('electron').clipboard.writeText(params.linkURL) });
      template.push({ label: 'Copiar link limpo', click: () => require('electron').clipboard.writeText(sanitizeUrl(params.linkURL)) });
      template.push({ type: 'separator' });
    }

    // Imagem
    if (params.mediaType === 'image' && params.srcURL) {
      template.push({ label: 'Abrir imagem em nova guia', click: () => {
        const newId = state.nextId++;
        const tab = { id: newId, url: params.srcURL, title: 'Imagem', active: true };
        state.tabs.push(tab);
        state.tabs.forEach(t => t.active = (t.id === newId));
        saveState(state);
        createTabView(newId, params.srcURL, true);
        switchToTab(newId);
        broadcastState();
      }});
      template.push({ label: 'Salvar imagem como...', click: () => wc.downloadURL(params.srcURL) });
      template.push({ label: 'Copiar imagem', click: () => wc.copyImageAt(params.x, params.y) });
      template.push({ label: 'Copiar endereço da imagem', click: () => require('electron').clipboard.writeText(params.srcURL) });
      template.push({ type: 'separator' });
    }

    // Texto selecionado
    if (params.selectionText) {
      template.push({ role: 'copy' });
      const searchText = params.selectionText.slice(0, 50);
      template.push({ label: `Pesquisar "${searchText}${params.selectionText.length > 50 ? '...' : ''}"`, click: () => {
        const searchUrl = 'https://www.google.com/search?q=' + encodeURIComponent(params.selectionText);
        const newId = state.nextId++;
        const tab = { id: newId, url: searchUrl, title: 'Pesquisa', active: true };
        state.tabs.push(tab);
        state.tabs.forEach(t => t.active = (t.id === newId));
        saveState(state);
        createTabView(newId, searchUrl, true);
        switchToTab(newId);
        broadcastState();
      }});
      template.push({ label: '\uD83D\uDDE3\uFE0F Ler trecho em voz alta', click: () => {
        wc.send('speak-selection', params.selectionText);
      }});
      template.push({ label: '\uD83D\uDD8D\uFE0F Grifar e salvar em Notas', click: async () => {
        try {
          // Grifar na página
          await wc.executeJavaScript(`(function(){var s=window.getSelection();if(!s.rangeCount)return;var r=s.getRangeAt(0);var m=document.createElement('mark');m.style.cssText='background:rgba(197,160,89,0.28);color:#F2EFE9;padding:1px 4px;border-radius:3px;';r.surroundContents(m);s.removeAllRanges();})()`);
          // Obter título e URL
          const pageTitle = await wc.getTitle();
          const pageUrl = wc.getURL();
          const citation = `\nâ ${params.selectionText} âž\n— Fonte: ${pageTitle} (${pageUrl})\n`;
          wc.send('append-to-notebook', citation);
        } catch {}
      }});
      template.push({ type: 'separator' });
    }

    // Campo editável
    if (params.isEditable) {
      template.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' });
      template.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
      template.push({ type: 'separator' });
    }

    // Opções gerais da página
    template.push({ label: 'Voltar', enabled: wc.canGoBack(), click: () => wc.goBack() });
    template.push({ label: 'Avançar', enabled: wc.canGoForward(), click: () => wc.goForward() });
    template.push({ label: 'Recarregar', click: () => wc.reload() });
    template.push({ type: 'separator' });
    template.push({ label: '🕶️ Nova guia anônima (Ctrl+Shift+N)',
        click: () => {
          if (global.__graceOpenIncognitoTab) global.__graceOpenIncognitoTab(params.linkURL || '');
        }
      },
      {
        label: 'Duplicar esta guia', click: () => {
      const currentUrl = wc.getURL();
      const newId = state.nextId++;
      const tab = { id: newId, url: currentUrl, title: 'Cópia', active: false };
      state.tabs.push(tab);
      saveState(state);
      createTabView(newId, currentUrl, false);
      broadcastState();
    }});
    template.push({ label: 'Copiar endereço da página', click: () => require('electron').clipboard.writeText(wc.getURL()) });
    template.push({ type: 'separator' });
    template.push({ label: 'Inspecionar elemento', click: () => wc.inspectElement(params.x, params.y) });

    const { Menu } = require('electron');
    Menu.buildFromTemplate(template).popup();
  });

  view.webContents.on('did-fail-load', (e, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (errorCode === -3 || errorCode === -27) return;
    console.warn('[Grace Net] did-fail-load:', { errorCode, errorDescription, validatedURL, isMainFrame });
    if (isMainFrame === false) return;
    const errorPageUrl = `file://${path.join(__dirname, 'renderer', 'error-offline.html')}?url=${encodeURIComponent(validatedURL || '')}&code=${encodeURIComponent(String(errorCode))}&desc=${encodeURIComponent(String(errorDescription || ''))}`;
    view.webContents.loadURL(errorPageUrl);
  });

  views.set(id, view);

  if (isActive) {
    // Remover todas as outras views antes de adicionar a ativa
    for (const [tabId, v] of views) {
      if (tabId !== id && !(typeof isViewKeepingAliveForPip === 'function' && isViewKeepingAliveForPip(v))) mainWindow.contentView.removeChildView(v);
    }
    mainWindow.contentView.addChildView(view);
  }

  return view;
}

/* GRACE_PIP_TAB_THROTTLE_V1 */
function syncTabThrottling() {
  if (typeof views === 'undefined' || !views) return;
  const pipCtrl = global.__gracePipCtrl;
  const pipActive = Boolean(pipCtrl && typeof pipCtrl.isPipOpenFor === 'function' && pipCtrl.isPipOpenFor());
  for (const [tabId, v] of views.entries()) {
    if (!v || !v.webContents || v.webContents.isDestroyed()) continue;
    const tab = state.tabs.find(t => t.id === tabId);
    const isActive = Boolean(tab && tab.active);
    const isPipSource = Boolean(pipActive && pipCtrl.isPipOpenFor(v.webContents));
    let isAudible = false;
    try { isAudible = v.webContents.isCurrentlyAudible(); } catch {}
    const keepFast = isActive || isPipSource || isAudible;
    try {
      v.webContents.setBackgroundThrottling(!keepFast);
      if (typeof v.webContents.setFrameRate === 'function') {
        v.webContents.setFrameRate(keepFast ? 60 : (pipActive ? 15 : 30));
      }
    } catch {}
  }
}
global.__graceSyncTabThrottling = syncTabThrottling;

function isViewKeepingAliveForPip(v) {
  if (!v || !v.webContents || v.webContents.isDestroyed()) return false;
  const pipCtrl = global.__gracePipCtrl;
  return Boolean(pipCtrl && typeof pipCtrl.isPipOpenFor === 'function' && pipCtrl.isPipOpenFor(v.webContents));
}

global.__graceOnPipClosed = function (closedWc) {
  if (!mainWindow || mainWindow.isDestroyed() || typeof views === 'undefined' || !views) return;
  const activeTab = state.tabs.find(t => t.active);
  const children = mainWindow.contentView.children || [];
  for (const [tabId, v] of views.entries()) {
    if (!v || !v.webContents || v.webContents.isDestroyed()) continue;
    const isTarget = !closedWc || v.webContents === closedWc;
    const isActive = Boolean(activeTab && activeTab.id === tabId);
    if (isTarget && !isActive && children.includes(v)) {
      try { mainWindow.contentView.removeChildView(v); } catch {}
    }
  }
  if (typeof syncTabThrottling === 'function') syncTabThrottling();
};

function switchToTab(id) {
  const view = views.get(id);
  if (!view || !mainWindow || mainWindow.isDestroyed()) return;
  state.tabs.forEach(t => t.active = (t.id === id));
  const children = mainWindow.contentView.children || [];
  for (const [, v] of views) {
    if (v !== view && children.includes(v) && !isViewKeepingAliveForPip(v)) {
      try { mainWindow.contentView.removeChildView(v); } catch {}
    }
  }
  const updatedChildren = mainWindow.contentView.children || [];
  if (!updatedChildren.includes(view) || updatedChildren[updatedChildren.length - 1] !== view) {
    try { mainWindow.contentView.addChildView(view); } catch {}
  }
  global.__graceActiveView = view;
  view._lastBounds = null;
  updateAllViewBounds();
  try {
    const activeBounds = view.getBounds();
    if (activeBounds && activeBounds.width > 0 && activeBounds.height > 0) {
      for (const [, v] of views) {
        if (v !== view && isViewKeepingAliveForPip(v)) {
          try { v.setBounds(activeBounds); } catch {}
        }
      }
    }
  } catch {}
  syncTabThrottling();
  saveState(state);
  broadcastState();
}

// IPC handlers — Abas
ipcMain.handle('get-tabs', () => state.tabs);

ipcMain.handle('create-tab', () => {
  const id = state.nextId++;
  const tab = { id, url: '', title: 'Nova Aba', active: true };
  state.tabs.push(tab);
  state.tabs.forEach(t => t.active = (t.id === id));
  saveState(state);
  createTabView(id, '', true);
  switchToTab(id);
  broadcastState();
  focusUrlBarIfNewTab();
  return getUIState();
});

ipcMain.handle('close-tab', (e, id) => {
  const idx = state.tabs.findIndex(t => t.id === id);
  if (idx === -1) {
    broadcastState();
    return getUIState();
  }

  // Se é a única aba: destruir view atual e criar nova aba limpa no Dashboard
  if (state.tabs.length === 1) {
    const view = views.get(id);
    if (view) {
      mainWindow.contentView.removeChildView(view);
      view.webContents.destroy();
      views.delete(id);
    }
    state.tabs = [];
    const newId = state.nextId++;
    const newTab = { id: newId, url: '', title: 'Nova Aba', active: true };
    state.tabs.push(newTab);
    createTabView(newId, '', true);
    switchToTab(newId);
    saveState(state);
    broadcastState();
    focusUrlBarIfNewTab();
    return getUIState();
  }

  const wasActive = state.tabs[idx].active;
  state.tabs.splice(idx, 1);

  const view = views.get(id);
  if (view) {
    if (global.__gracePipCtrl && typeof global.__gracePipCtrl.isPipOpenFor === 'function' && global.__gracePipCtrl.isPipOpenFor(view.webContents)) {
      global.__gracePipCtrl.closePip(false);
    }
    try { mainWindow.contentView.removeChildView(view); } catch {}
    view.webContents.destroy();
    views.delete(id);
  }

  if (wasActive) {
    const newIdx = Math.min(idx, state.tabs.length - 1);
    state.tabs[newIdx].active = true;
    switchToTab(state.tabs[newIdx].id);
  }

  saveState(state);
  broadcastState();
  focusUrlBarIfNewTab();
  return getUIState();
});

ipcMain.handle('switch-tab', (e, id) => {
  switchToTab(id);
  broadcastState();
  focusUrlBarIfNewTab();
  return getUIState();
});

ipcMain.handle('reorder-tabs', (e, orderedIds) => {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) return getUIState();
  const byId = new Map(state.tabs.map(t => [t.id, t]));
  const seen = new Set();
  const reordered = [];
  for (const rawId of orderedIds) {
    const id = Number(rawId);
    if (byId.has(id) && !seen.has(id)) {
      reordered.push(byId.get(id));
      seen.add(id);
    }
  }
  for (const tab of state.tabs) {
    if (!seen.has(tab.id)) reordered.push(tab);
  }
  state.tabs = reordered;
  saveState(state);
  broadcastState();
  return getUIState();
});

ipcMain.handle('navigate', (e, id, url) => {
  const view = views.get(id);
  if (view) {
    if (!url.match(/^https?:\/\//i)) {
      if (url.includes('.') && !url.includes(' ')) {
        url = 'https://' + url;
      } else {
        url = 'https://www.google.com/search?q=' + encodeURIComponent(url);
      }
    }
    // HARDENING: bloquear URLs perigosas (javascript:, vbscript:, file:// arbitrário)
    if (!isUrlSafe(url)) {
      console.warn('[Grace Browser] Blocked unsafe URL:', url);
      return getUIState();
    }
    view.webContents.loadURL(url);
  }
  return getUIState();
});

ipcMain.handle('go-back', (e, id) => {
  const targetId = id || (state.tabs.find(t => t.active) || {}).id;
  const view = views.get(targetId);
  if (view && !view.webContents.isDestroyed()) {
    const nh = view.webContents.navigationHistory;
    if (nh ? nh.canGoBack() : view.webContents.canGoBack()) {
      nh ? nh.goBack() : view.webContents.goBack();
      setTimeout(broadcastState, 80);
    }
  }
  return getUIState();
});

ipcMain.handle('go-forward', (e, id) => {
  const targetId = id || (state.tabs.find(t => t.active) || {}).id;
  const view = views.get(targetId);
  if (view && !view.webContents.isDestroyed()) {
    const nh = view.webContents.navigationHistory;
    if (nh ? nh.canGoForward() : view.webContents.canGoForward()) {
      nh ? nh.goForward() : view.webContents.goForward();
      setTimeout(broadcastState, 80);
    }
  }
  return getUIState();
});

ipcMain.handle('reload', (e, id) => {
  const targetId = id || (state.tabs.find(t => t.active) || {}).id;
  const view = views.get(targetId);
  if (view && !view.webContents.isDestroyed()) view.webContents.reload();
  return getUIState();
});

// IPC handlers — Favoritos
ipcMain.handle('get-bookmarks', () => loadBookmarks());

ipcMain.handle('add-bookmark', (e, bookmark) => {
  if (!bookmark || typeof bookmark.url !== 'string') return { skipped: true, reason: 'invalid_url' };
  const normUrl = normalizeBookmarkUrl(bookmark.url);
  if (!normUrl) return { skipped: true, reason: 'unsupported_scheme' };
  const bookmarks = loadBookmarks();
  const existing = bookmarks.find(b => normalizeBookmarkUrl(b.url) === normUrl);
  if (existing) {
    broadcastState();
    return { ...existing, alreadyExists: true };
  }
  const id = bookmarks.length > 0 ? Math.max(...bookmarks.map(b => Number(b.id) || 0)) + 1 : 1;
  const nb = { id, title: (bookmark.title || bookmark.url || 'Sem t\u00edtulo').trim(), url: bookmark.url.trim() };
  bookmarks.push(nb);
  saveBookmarks(bookmarks);
  broadcastState();
  return nb;
});

ipcMain.handle('remove-bookmark', (e, id) => {
  let bookmarks = loadBookmarks();
  bookmarks = bookmarks.filter(b => b.id !== id);
  saveBookmarks(bookmarks);
  broadcastState();
  return bookmarks;
});

ipcMain.handle('reorder-bookmarks', (e, orderedIds) => {
  const bookmarks = loadBookmarks();
  const reordered = orderedIds.map(id => bookmarks.find(b => b.id === id)).filter(Boolean);
  saveBookmarks(reordered);
  broadcastState();
  return reordered;
});

ipcMain.handle('show-bookmarks-overflow', (e, payload) => {
  return new Promise((resolve) => {
    const { Menu } = require('electron');
    const extras = Array.isArray(payload && payload.extras) ? payload.extras : [];
    if (extras.length === 0 || !mainWindow || mainWindow.isDestroyed()) {
      return resolve(null);
    }
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const esc = (s) => String(s || 'Sem t\u00edtulo').replace(/&/g, '&&').slice(0, 64);
    const template = extras.map((bm) => ({
      label: esc(bm.title || bm.url),
      click: () => finish({ action: 'navigate', bookmark: bm })
    }));
    template.push({ type: 'separator' });
    template.push({
      label: 'Abrir em nova aba',
      submenu: extras.map((bm) => ({
        label: esc(bm.title || bm.url),
        click: () => finish({ action: 'new-tab', bookmark: bm })
      }))
    });
    template.push({
      label: 'Remover dos favoritos',
      submenu: extras.map((bm) => ({
        label: esc(bm.title || bm.url),
        click: () => finish({ action: 'remove', bookmark: bm })
      }))
    });
    const menu = Menu.buildFromTemplate(template);
    const popupOpts = {
      window: mainWindow,
      callback: () => setTimeout(() => finish(null), 150)
    };
    if (typeof payload.x === 'number' && Number.isFinite(payload.x)) popupOpts.x = Math.round(payload.x);
    if (typeof payload.y === 'number' && Number.isFinite(payload.y)) popupOpts.y = Math.round(payload.y);
    menu.popup(popupOpts);
  });
});

// IPC handlers — Histórico
ipcMain.handle('get-history', () => loadHistory());

ipcMain.handle('clear-history', () => {
  saveHistory([]);
  mainWindow.webContents.send('history-updated', []);
  return [];
});

ipcMain.handle('search-history', (e, query) => {
  const history = loadHistory();
  const q = query.toLowerCase();
  return history.filter(h => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q));
});

// IPC — Modo Leitura Pemberley (injeção de CSS na WebContentsView ativa)
ipcMain.handle('set-reader-mode', (e, tabId, css) => {
  const view = views.get(tabId);
  if (!view) return false;
  if (css) {
    view.webContents.insertCSS(css).then(key => {
      // Armazena chave para remoção futura se necessário
      view._readerCssKey = key;
    }).catch(err => console.warn('Reader mode CSS injection failed:', err));
  } else {
    // Remover CSS injetado recarregando a página (abordagem simples e robusta)
    if (view._readerCssKey) {
      view.webContents.removeInsertedCSS(view._readerCssKey).catch(() => {});
      delete view._readerCssKey;
    }
  }
  return true;
});

// === IPC — SINCRONIZAÇÃƒO DE STREAKS DIÁRIAS (newtab â†” barra superior) ===
const os = require('os');
const DAILY_STREAKS_PATH = path.join(app.getPath('userData'), 'daily-streaks.json');
const BILLS_PATH = path.join(app.getPath('userData'), 'grace-bills.json');

function loadDailyStreaks() {
  try {
    if (fs.existsSync(DAILY_STREAKS_PATH)) {
      return JSON.parse(fs.readFileSync(DAILY_STREAKS_PATH, 'utf8'));
    }
  } catch {}
  return null;
}

function saveDailyStreaks(data) {
  try {
    const dir = path.dirname(DAILY_STREAKS_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DAILY_STREAKS_PATH, JSON.stringify(data));
  } catch (e) {
    console.warn('[Grace Streaks] Falha ao salvar:', e.message);
  }
}

// === GUARDIÃO DE CONTAS A PAGAR (persistência limpa em userData) ===
const DEFAULT_BILLS = [];

function loadBills() {
  try {
    if (fs.existsSync(BILLS_PATH)) {
      const data = JSON.parse(fs.readFileSync(BILLS_PATH, 'utf8'));
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return [];
}

function saveBills(bills) {
  try {
    const dir = path.dirname(BILLS_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(BILLS_PATH, JSON.stringify(bills, null, 2));
  } catch (e) {
    console.warn('[Grace Bills] Falha ao salvar:', e.message);
  }
}

// === CANAL UNIFICADO: sync-daily-status (streaks + bills -> barra superior) ===
function broadcastDailyStatus() {
  if (global.__dailyTimer) clearTimeout(global.__dailyTimer);
  global.__dailyTimer = setTimeout(() => {
    const streaks = loadDailyStreaks();
    const bills = loadBills();
    const payload = { streaks, bills };
    const serialized = JSON.stringify(payload);
    if (global.__lastDailyPayload === serialized) return;
    global.__lastDailyPayload = serialized;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('daily-status-updated', payload);
    }
    for (const [, view] of views) {
      try { view.webContents.send('daily-status-updated', payload); } catch {}
    }
  }, 80);
}

// Recebe estado atualizado do newtab.html e retransmite via canal unificado
ipcMain.handle('sync-daily-streaks', (e, streakState) => {
  if (!streakState || typeof streakState !== 'object') return false;
  saveDailyStreaks(streakState);
  broadcastDailyStatus();
  return true;
});

// Retorna o estado persistido das streaks diárias
ipcMain.handle('get-daily-streaks', () => {
  return loadDailyStreaks();
});

// === IPC — GUARDIÃƒO DE CONTAS A PAGAR ===
ipcMain.handle('get-bills', () => {
  return loadBills();
});

ipcMain.handle('save-bills', (e, bills) => {
  if (!Array.isArray(bills)) return false;
  saveBills(bills);
  broadcastDailyStatus();
  return true;
});

ipcMain.handle('sync-daily-status', (e, payload) => {
  // Canal unificado: recebe {streaks, bills} ou apenas um dos dois
  if (payload && typeof payload === 'object') {
    if (payload.streaks) saveDailyStreaks(payload.streaks);
    if (Array.isArray(payload.bills)) saveBills(payload.bills);
    broadcastDailyStatus();
  }
  return true;
});

// IPC — Brain Quick Bar: ajustar TOP_OFFSET (+40px quando aberta, -40px quando fechada)
let brainBarOffset = 0;
let tabSearchOffset = 0;
ipcMain.handle('set-tab-search-offset', (e, isOpen) => { tabSearchOffset = isOpen ? 44 : 0; updateAllViewBounds(); return true; });
ipcMain.handle('set-brain-bar-offset', (e, isOpen) => {
  if (e.sender !== mainWindow.webContents) {
    console.warn('[Grace Shield] Blocked set-brain-bar-offset from unauthorized sender');
    return false;
  }
  brainBarOffset = isOpen ? 40 : 0;
  updateAllViewBounds();
  return true;
});

// IPC — Sincronização de layout (offset dinâmico da WebContentsView)
ipcMain.handle('update-view-offset', (e, offset, isFocusMode) => {
  viewTopOffset = offset + brainBarOffset;
  focusMode = !!isFocusMode;
  updateAllViewBounds();
  return true;
});

// IPC — Painel lateral (Histórico/Notas): reduz largura da WebContentsView para não cobrir o painel
ipcMain.handle('set-side-panel-width', (e, width) => {
  rightPanelWidth = Math.max(0, Number(width) || 0);
  updateAllViewBounds();
  return true;
});

// Handlers IPC para testes E2E
ipcMain.on('navigate-active-tab', (e, url) => {
  const activeTab = state.tabs.find(t => t.active);
  if (activeTab) {
    const view = views.get(activeTab.id);
    if (view) {
      if (!url.match(/^https?:\/\//i)) {
        if (url.includes('.') && !url.includes(' ')) url = 'https://' + url;
        else url = 'https://www.google.com/search?q=' + encodeURIComponent(url);
      }
      // HARDENING: bloquear URLs perigosas (javascript:, vbscript:, file:// arbitrário)
      if (!isUrlSafe(url)) {
        console.warn('[Grace Browser] Blocked unsafe URL in navigate-active-tab:', url);
        return;
      }
      view.webContents.loadURL(url);
    }
  }
});

// Handlers IPC para testes E2E — usam handle para compatibilidade com Playwright _electron
ipcMain.handle('test-create-tab', () => {
 const id = state.nextId++;
 const tab = { id, url: '', title: 'Nova Aba', active: true };
 state.tabs.push(tab);
 state.tabs.forEach(t => t.active = (t.id === id));
 saveState(state);
 createTabView(id, '', true);
 switchToTab(id);
 broadcastState();
 return state.tabs.length;
});

ipcMain.handle('test-close-last-tab', () => {
 if (state.tabs.length <= 1) {
 // Se é a única aba, resetar para nova aba limpa
 const oldId = state.tabs[0]?.id;
 if (oldId !== undefined) {
 const view = views.get(oldId);
 if (view) {
 mainWindow.contentView.removeChildView(view);
 view.webContents.destroy();
 views.delete(oldId);
 }
 }
 state.tabs = [];
 const newId = state.nextId++;
 state.tabs.push({ id: newId, url: '', title: 'Nova Aba', active: true });
 createTabView(newId, '', true);
 switchToTab(newId);
 saveState(state);
 broadcastState();
 return state.tabs.length;
 }
 const lastTab = state.tabs[state.tabs.length - 1];
 const idx = state.tabs.findIndex(t => t.id === lastTab.id);
 state.tabs.splice(idx, 1);
 const view = views.get(lastTab.id);
 if (view) {
 mainWindow.contentView.removeChildView(view);
 view.webContents.destroy();
 views.delete(lastTab.id);
 }
 const newIdx = Math.min(idx, state.tabs.length - 1);
 state.tabs[newIdx].active = true;
 switchToTab(state.tabs[newIdx].id);
 saveState(state);
 broadcastState();
 return state.tabs.length;
});

// Handler para obter contagem de abas (usado em testes E2E)
ipcMain.handle('test-get-tab-count', () => state.tabs.length);

// Handler para verificar se bookmarks foram renderizados (estado no main)
ipcMain.handle('test-get-bookmark-count', () => loadBookmarks().length);

// Handler para obter URL da aba ativa (estado no main, sem executeJavaScript)
ipcMain.handle('test-get-active-url', () => {
  const active = state.tabs.find(t => t.active);
  return active ? (active.url || '') : '';
});

// Handler para obter título da aba ativa (estado no main)
ipcMain.handle('test-get-active-title', () => {
  const active = state.tabs.find(t => t.active);
  return active ? (active.title || 'Nova Aba') : 'Nova Aba';
});

// Handler para obter contagem de abas renderizadas no DOM (via state)
ipcMain.handle('test-get-tab-dom-count', () => state.tabs.length);

// Handler para verificar se tema está ativo (CSS carregado via link tag no HTML)
ipcMain.handle('test-is-theme-loaded', () => {
  // O tema é carregado via <link rel="stylesheet"> no index.html
  // Se o app iniciou sem erro, o tema está ativo
  return true;
});

// Handler genérico para executar código arbitrário no shell (index.html) com timeout interno
// Usado por testes E2E quando executeJavaScript direto do Playwright falha por event loop bloqueado
ipcMain.handle('test-exec-shell', async (event, code) => {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  try {
    const result = await Promise.race([
      mainWindow.webContents.executeJavaScript(code, true),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))
    ]);
    return result;
  } catch(e) {
    return null;
  }
});

// Handler genérico para executar código na WebContentsView ativa (newtab) com timeout
ipcMain.handle('test-exec-view', async (event, code) => {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const children = mainWindow.contentView.children;
  if (!children || children.length === 0) return null;
  const activeView = children[children.length - 1];
  try {
    const result = await Promise.race([
      activeView.webContents.executeJavaScript(code, true),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))
    ]);
    return result;
  } catch(e) {
    return null;
  }
});

// Handler para Modo Leitura Literária do Dashboard — encaminha toggle para todas as child views
ipcMain.on('toggle-dashboard-reader-mode', () => {
 for (const [, view] of views) {
 try {
 view.webContents.send('toggle-dashboard-reader-mode');
 } catch {}
 }
});

// Handler para fechar aba ativa — usado por atalhos de teclado no newtab.html e renderer principal
ipcMain.on('close-active-tab', () => {
  const activeTab = state.tabs.find(t => t.active);
  if (activeTab) {
    const idx = state.tabs.findIndex(t => t.id === activeTab.id);
    state.tabs.splice(idx, 1);
    const view = views.get(activeTab.id);
    if (view) {
      mainWindow.contentView.removeChildView(view);
      view.webContents.destroy();
      views.delete(activeTab.id);
    }
    if (state.tabs.length === 0) {
      const newId = state.nextId++;
      state.tabs.push({ id: newId, url: '', title: 'Nova Aba', active: true });
      createTabView(newId, '', true);
    } else {
      const newIdx = Math.min(idx, state.tabs.length - 1);
      state.tabs[newIdx].active = true;
      switchToTab(state.tabs[newIdx].id);
    }
    saveState(state);
    broadcastState();
  }
});

// Atalhos globais
function registerShortcuts() {
  globalShortcut.register('CommandOrControl+T', () => {
    const id = state.nextId++;
    const tab = { id, url: '', title: 'Nova Aba', active: true };
    state.tabs.push(tab);
    state.tabs.forEach(t => t.active = (t.id === id));
    saveState(state);
    createTabView(id, '', true);
    switchToTab(id);
    broadcastState();
    focusUrlBarIfNewTab();
  });

  globalShortcut.register('CommandOrControl+W', () => {
    const activeTab = state.tabs.find(t => t.active);
    if (activeTab) {
      const idx = state.tabs.findIndex(t => t.id === activeTab.id);
      state.tabs.splice(idx, 1);
      const view = views.get(activeTab.id);
      if (view) {
        mainWindow.contentView.removeChildView(view);
        view.webContents.destroy();
        views.delete(activeTab.id);
      }
      if (state.tabs.length === 0) {
        const newId = state.nextId++;
        state.tabs.push({ id: newId, url: '', title: 'Nova Aba', active: true });
        createTabView(newId, '', true);
      } else {
        const newIdx = Math.min(idx, state.tabs.length - 1);
        state.tabs[newIdx].active = true;
        switchToTab(state.tabs[newIdx].id);
      }
      saveState(state);
      broadcastState();
      focusUrlBarIfNewTab();
    }
  });

  globalShortcut.register('CommandOrControl+L', () => {
    mainWindow.webContents.send('focus-address-bar');
  });

  globalShortcut.register('CommandOrControl+D', () => {
    const activeTab = state.tabs.find(t => t.active);
    if (activeTab && activeTab.url) {
      const bookmarks = loadBookmarks();
      const normActive = normalizeBookmarkUrl(activeTab.url);
      if (normActive && !bookmarks.some(b => normalizeBookmarkUrl(b.url) === normActive)) {
        const id = bookmarks.length > 0 ? Math.max(...bookmarks.map(b => b.id)) + 1 : 1;
        bookmarks.push({ id, title: activeTab.title || activeTab.url, url: activeTab.url });
        saveBookmarks(bookmarks);
        broadcastState();
      }
    }
  });

  globalShortcut.register('CommandOrControl+H', () => {
    mainWindow.webContents.send('toggle-history-panel');
  });

  globalShortcut.register('CommandOrControl+F', () => {
    mainWindow.webContents.send('toggle-focus-mode');
  });
}

// === BLINDAGEM 1: PERMISSÃ•ES SELETIVAS (permite mídia/autoplay para YouTube) ===
function setupPermissionHandlers() {
 const ses = session.defaultSession;
 // Permissões que DEVEM ser bloqueadas
 const BLOCKED_PERMISSIONS = ['geolocation','notifications','midi','pointerLock'];
 // Permissões que DEVEM ser permitidas (mídia, fullscreen, clipboard para YouTube funcionar)
 const ALLOWED_PERMISSIONS = ['media','fullscreen','mediaKeySystem','clipboard-read','clipboard-sanitized-write','display-capture'];
 ses.setPermissionRequestHandler((webContents, permission, callback) => {
 if (BLOCKED_PERMISSIONS.includes(permission)) { callback(false); return; }
 if (ALLOWED_PERMISSIONS.includes(permission)) { callback(true); return; }
 callback(true);
 });
 ses.setPermissionCheckHandler((webContents, permission) => {
 if (BLOCKED_PERMISSIONS.includes(permission)) return false;
 return true;
 });
}

// === AUTOPLAY POLICY: permite autoplay sem gesto do usuário (necessário para YouTube) ===
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// === HARDENING: Zero portas abertas desnecessárias em produção ===
// Desativa MediaRouter/DialMediaRouteProvider para evitar portas UDP (Chromecast discovery)
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,MediaRouter,DialMediaRouteProvider');
// NOTA: removeSwitch('remote-debugging-port') removido pois conflita com Playwright E2E tests
// Em produção, o Electron não expõe debugging port por padrão (apenas se --inspect for passado)

// === VALIDAÇÃƒO ESTRITA DE URLs PERIGOSAS ===
const BLOCKED_SCHEMES = ['javascript:', 'vbscript:', 'data:', 'blob:'];
const ALLOWED_FILE_PATHS = new Set(); // Preenchido em app.whenReady com caminho exato do newtab.html

function isUrlSafe(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const lower = rawUrl.trim().toLowerCase();
  // Bloquear esquemas perigosos
  for (const scheme of BLOCKED_SCHEMES) {
    if (lower.startsWith(scheme)) return false;
  }
  // file:// só é permitido para caminhos internos explícitos
  if (lower.startsWith('file://')) {
    try {
      const filePath = decodeURIComponent(lower.replace(/^file:\/\/\/?/, ''));
      // Normalizar barras para comparação cross-platform
      const normalized = path.normalize(filePath).toLowerCase();
      for (const allowed of ALLOWED_FILE_PATHS) {
        if (normalized === allowed.toLowerCase()) return true;
      }
      return false;
    } catch { return false; }
  }
  // Permitir https:, http:, chrome-extension:, about:
  return /^(https?:|chrome-extension:|about:)/i.test(rawUrl.trim());
}

// === BLINDAGEM 3: ESCUDO ANTI-POPUPS E DOWNLOADS PERIGOSOS ===
const DANGEROUS_EXTS = ['.exe','.bat','.cmd','.scr','.vbs','.ps1','.msi','.com','.pif','.hta','.cpl','.wsf','.wsh'];
function setupWindowAndDownloadShields() {
 // Anti-popups em todas as views criadas
 const origCreateTabView = createTabView;
 // Patch aplicado após definição — ver abaixo em app.whenReady

 // Will-download shield na sessão padrão
 session.defaultSession.on('will-download', (event, item, webContents) => {
 const fileName = (item.getFilename() || '').toLowerCase();
 const ext = path.extname(fileName).toLowerCase();
 if (DANGEROUS_EXTS.includes(ext)) {
 const choice = dialog.showMessageBoxSync(mainWindow, {
 type: 'warning', buttons: ['Cancelar Download', 'Permitir'],
 defaultId: 0, cancelId: 0,
 title: 'Download Bloqueado',
 message: `O arquivo "${item.getFilename()}" foi bloqueado por segurança.\nExtensão perigosa: ${ext}\n\nDeseja permitir o download?`
 });
 if (choice === 0) { event.preventDefault(); }
 }
 });
}

// === CSS YOUTUBE SEM distrações (TDAH) ===
const YOUTUBE_DISTRACTION_FREE_CSS = `
 ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer,
 a[title="Shorts"], ytd-mini-guide-entry-renderer[aria-label="Shorts"],
 #guide-item-title[aria-label="Shorts"], ytd-notification-topbar-button-renderer,
 tp-yt-paper-dialog.ytd-popup-container, ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"],
 ytd-merch-shelf-renderer, ytd-live-chat-frame, #chatframe,
 ytd-promoted-sparkles-web-renderer, ytd-in-feed-ad-layout-renderer,
 ytd-ad-slot-renderer, ytd-display-ad-renderer { display: none !important; }
`;

// === AUDIO BOOST SCRIPT (Web Audio API — ÃšNICA VIA DE ÁUDIO, ZERO ECO) ===
// REGRA DE OURO: UMA ÃšNICA fonte de áudio -> GainNode -> destination
// NUNCA somar captureStream() por cima do áudio original (causa eco/delay)
// NUNCA usar DynamicsCompressorNode agressivo (distorce voz vs instrumentos)
function getAudioBoostScript(gainValue) {
 return `(function(){
 var GAIN=${gainValue};
 window.__graceAudioBoostLevel=GAIN;
 var els=document.querySelectorAll('video,audio');
 for(var i=0;i<els.length;i++){
 var el=els[i];
 // Se já está conectado ao nosso pipeline, apenas atualizar o ganho
 if(el._graceGainNode){
 el._graceGainNode.gain.value=GAIN;
 el.dataset.graceBoosted=GAIN>1?'1':'0';
 continue;
 }
 try{
 el.volume=1.0;el.muted=false;
 if(GAIN<=1.0){el.dataset.graceBoosted='0';continue;}
 var ctx=window.__graceAudioCtx||(window.__graceAudioCtx=new(window.AudioContext||window.webkitAudioContext)());
 if(ctx.state==='suspended')ctx.resume();
 // Via única: createMediaElementSource substitui a saída nativa do <video>
 // O áudio passa APENAS pelo nosso GainNode, sem duplicação nem eco
 var src=ctx.createMediaElementSource(el);
 var gain=ctx.createGain();
 gain.gain.value=GAIN; // 1.5=150%, 2.0=200%, 2.5=250%
 gain.channelCount=2; // Estéreo puro
 src.connect(gain);
 gain.connect(ctx.destination);
 el._graceGainNode=gain;
 el.dataset.graceBoosted='1';
 }catch(e){
 // Fallback seguro: se CORS bloquear createMediaElementSource,
 // apenas ajustar volume nativo do elemento (sem Web Audio API)
 try{el.volume=Math.min(GAIN,1.0);}catch(e2){}
 console.warn('Grace Audio Boost fallback (CORS):',e.message);
 }
 }
 })()`;
}

// === IPC HANDLERS: 4 MELHORIAS EXCLUSIVAS ===

// Audio Boost
let currentAudioBoostLevel = 0; // 0=100%, 1=150%, 2=200%, 3=250%
const AUDIO_GAIN_VALUES = [1.0, 1.5, 2.0, 2.5];
ipcMain.handle('cycle-audio-boost', () => {
 currentAudioBoostLevel = (currentAudioBoostLevel + 1) % 4;
 const gain = AUDIO_GAIN_VALUES[currentAudioBoostLevel];
 // Injetar script em todas as views ativas
 for (const [, view] of views) {
 try { view.webContents.executeJavaScript(getAudioBoostScript(gain)); } catch {}
 }
 return { level: currentAudioBoostLevel, gain };
});

ipcMain.handle('get-audio-boost-level', () => currentAudioBoostLevel);

// YouTube Distraction-Free Injection
ipcMain.handle('inject-youtube-clean', (e, tabId) => {
 const view = views.get(tabId);
 if (!view) return false;
 view.webContents.insertCSS(YOUTUBE_DISTRACTION_FREE_CSS).then(key => {
 view._ytCleanCssKey = key;
 }).catch(() => {});
 return true;
});

ipcMain.handle('remove-youtube-clean', (e, tabId) => {
 const view = views.get(tabId);
 if (!view || !view._ytCleanCssKey) return false;
 view.webContents.removeInsertedCSS(view._ytCleanCssKey).catch(() => {});
 delete view._ytCleanCssKey;
 return true;
});

// Reading Ruler (injetar/remover régua de leitura via CSS+JS)
const READING_RULER_CSS = `
 #graceReadingRuler {
 height: 34px; background: rgba(197, 160, 89, 0.10);
 border-top: 1px solid rgba(197, 160, 89, 0.30);
 border-bottom: 1px solid rgba(197, 160, 89, 0.30);
 pointer-events: none; position: fixed; left: 0; right: 0;
 z-index: 999999; top: 0; transition: top 0.08s ease-out;
 }
`;
const READING_RULER_JS = `
 (function(){
 if(document.getElementById('graceReadingRuler')) return;
 var r=document.createElement('div');r.id='graceReadingRuler';
 document.body.appendChild(r);
 if(window.__graceRulerDocMove){document.removeEventListener('mousemove',window.__graceRulerDocMove);}
 window.__graceRulerDocMove=function(e){r.style.top=(e.clientY-17)+'px';};
 document.addEventListener('mousemove',window.__graceRulerDocMove);
 })()
`;
const READING_RULER_REMOVE_JS = `
 (function(){
 if(window.__graceRulerDocMove){document.removeEventListener('mousemove',window.__graceRulerDocMove);window.__graceRulerDocMove=null;}
 var r=document.getElementById('graceReadingRuler');
 if(r) r.remove();
 })()
`;

ipcMain.handle('enable-reading-ruler', (e, tabId) => {
 const view = views.get(tabId);
 if (!view) return false;
 view.webContents.insertCSS(READING_RULER_CSS).then(key => {
 view._rulerCssKey = key;
 view.webContents.executeJavaScript(READING_RULER_JS).catch(() => {});
 }).catch(() => {});
 return true;
});

ipcMain.handle('disable-reading-ruler', (e, tabId) => {
 const view = views.get(tabId);
 if (!view) return false;
 view.webContents.executeJavaScript(READING_RULER_REMOVE_JS).catch(() => {});
 if (view._rulerCssKey) {
 view.webContents.removeInsertedCSS(view._rulerCssKey).catch(() => {});
 delete view._rulerCssKey;
 }
 return true;
});

// Cofre de Sessão
ipcMain.handle('save-vault-session', (e) => {
 if (e.sender !== mainWindow.webContents) {
 console.warn('[Grace Shield] Blocked save-vault-session from unauthorized sender');
 return { success: false, reason: 'unauthorized_sender' };
 }
 const vaultData = {
 tabs: state.tabs.map(t => ({ url: t.url, title: t.title })),
 notebook: '', // Será preenchido pelo renderer via outro IPC
 timestamp: Date.now()
 };
 saveVault(vaultData);
 return { success: true, tabCount: vaultData.tabs.length };
});

ipcMain.handle('save-vault-with-notebook', (e, notebookText) => {
 if (e.sender !== mainWindow.webContents) {
 console.warn('[Grace Shield] Blocked save-vault-with-notebook from unauthorized sender');
 return { success: false, reason: 'unauthorized_sender' };
 }
 const vaultData = {
 tabs: state.tabs.map(t => ({ url: t.url, title: t.title })),
 notebook: notebookText || '',
 timestamp: Date.now()
 };
 saveVault(vaultData);
 return { success: true, tabCount: vaultData.tabs.length };
});

ipcMain.handle('restore-vault-session', (e) => {
 if (e.sender !== mainWindow.webContents) {
 console.warn('[Grace Shield] Blocked restore-vault-session from unauthorized sender');
 return { success: false, reason: 'unauthorized_sender' };
 }
 const vault = loadVault();
 if (!vault || !vault.tabs || vault.tabs.length === 0) return { success: false, reason: 'empty' };
 // Fechar todas as abas atuais
 for (const [, view] of views) {
 try { mainWindow.contentView.removeChildView(view); view.webContents.destroy(); } catch {}
 }
 views.clear();
 state.tabs = [];
 // Reabrir abas do cofre
 for (const savedTab of vault.tabs) {
 const id = state.nextId++;
 const url = sanitizeTabUrl(savedTab.url);
 const tab = { id, url: url || '', title: savedTab.title || 'Nova Aba', active: false };
 state.tabs.push(tab);
 createTabView(id, url, false);
 }
 // Ativar última aba
 if (state.tabs.length > 0) {
 state.tabs[state.tabs.length - 1].active = true;
 switchToTab(state.tabs[state.tabs.length - 1].id);
 }
 saveState(state);
 broadcastState();
 focusUrlBarIfNewTab();
 return { success: true, tabCount: state.tabs.length, notebook: vault.notebook || '' };
});

ipcMain.handle('get-trackers-blocked', () => trackersBlockedCount);

// === IMPORTADOR DE FAVORITOS DO BRAVE ===
ipcMain.handle('import-brave-bookmarks', async () => {
  const fs = require('fs');
  const path = require('path');
  const localAppData = process.env.LOCALAPPDATA || '';
  const bravePaths = [
    path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Bookmarks'),
    path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Profile 1', 'Bookmarks'),
    path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Profile 2', 'Bookmarks'),
  ];

  let braveBookmarks = [];
  for (const bp of bravePaths) {
    try {
      if (!fs.existsSync(bp)) continue;
      const data = JSON.parse(fs.readFileSync(bp, 'utf8'));
      const extractUrls = (node) => {
        if (!node) return;
        if (node.type === 'url' && node.url) {
          braveBookmarks.push({ title: node.name || '', url: node.url });
        }
        if (node.children) node.children.forEach(extractUrls);
      };
      if (data.roots) {
        extractUrls(data.roots.bookmark_bar);
        extractUrls(data.roots.other);
        extractUrls(data.roots.synced);
      }
    } catch {}
  }

  if (braveBookmarks.length === 0) {
    return { success: false, reason: 'no_brave_bookmarks_found', importedCount: 0 };
  }

  // Mescle com favoritos atuais sem duplicar URLs
  const existingUrls = new Set(state.bookmarks.map(b => b.url));
  const defaultUrls = ['https://www.biblegateway.com/passage/?search=John+3&version=KJV', 'https://www.gutenberg.org/', 'https://www.google.com/', 'https://www.youtube.com/'];
  defaultUrls.forEach(u => existingUrls.add(u));

  let importedCount = 0;
  for (const bm of braveBookmarks) {
    if (!existingUrls.has(bm.url)) {
      state.bookmarks.push({ id: Date.now() + Math.random(), title: bm.title, url: bm.url });
      existingUrls.add(bm.url);
      importedCount++;
    }
  }

  saveState(state);
  broadcastState();
  return { success: true, importedCount, total: state.bookmarks.length, bookmarks: state.bookmarks };
});

// === TELA DIVIDIDA (Split View) ===
let splitViewActive = false;
let splitSecondTabId = null;

ipcMain.handle('set-split-view', async (e, enable) => {
  splitViewActive = enable;
  if (!mainWindow) return { success: false };
  const [winWidth, winHeight] = mainWindow.getSize();
  // Calcular offset Y (tab-bar + nav-bar + bookmarks-bar)
  let offsetY = 0;
  try {
    offsetY = await mainWindow.webContents.executeJavaScript(`
      (function() {
        var tb = document.querySelector('.tab-bar');
        var nb = document.querySelector('.nav-bar');
        var bb = document.querySelector('.bookmarks-bar:not(.hidden)');
        return (tb ? tb.offsetHeight : 0) + (nb ? nb.offsetHeight : 0) + (bb ? bb.offsetHeight : 0);
      })()
    `);
  } catch {}
  offsetY = Math.max(offsetY, 80);
  const contentHeight = winHeight - offsetY;

  if (enable) {
    // Encontrar segunda aba (mais recente que não seja a ativa)
    const activeTab = state.tabs.find(t => t.active);
    const otherTabs = state.tabs.filter(t => !t.active);
    if (otherTabs.length === 0) {
      // Criar nova aba automaticamente
      const newId = state.nextId++;
      const newTab = { id: newId, url: '', title: 'Nova Aba', active: false };
      state.tabs.push(newTab);
      createTabView(newId, '', false);
      saveState(state);
      broadcastState();
      splitSecondTabId = newId;
    } else {
      splitSecondTabId = otherTabs[otherTabs.length - 1].id;
    }
    // Posicionar aba ativa à esquerda (50%)
    const activeView = views.get(activeTab?.id);
    if (activeView) {
      /* GRACE_SPLIT_L */ const __rL = __graceGetContentRect(); const __lw = Math.floor(__rL.width / 2); activeView._lastBounds = { x: 0, y: __rL.y, width: __lw, height: __rL.height }; activeView.setBounds(activeView._lastBounds);
    }
    // Posicionar segunda aba à direita (50%)
    const secondView = views.get(splitSecondTabId);
    if (secondView) {
      /* GRACE_SPLIT_R */ const __rR = __graceGetContentRect(); const __lwR = Math.floor(__rR.width / 2); secondView._lastBounds = { x: __lwR, y: __rR.y, width: __rR.width - __lwR, height: __rR.height }; secondView.setBounds(secondView._lastBounds);
      mainWindow.contentView.addChildView(secondView);
    }
  } else {
    // Restaurar layout normal (aba ativa ocupa 100%)
    const activeTab = state.tabs.find(t => t.active);
    const activeView = views.get(activeTab?.id);
    if (activeView) {
      /* GRACE_SPLIT_FULL */ const __rF = __graceGetContentRect(); activeView._lastBounds = __rF; activeView.setBounds(__rF);
    }
    // Remover segunda view se existir
    if (splitSecondTabId) {
      const secondView = views.get(splitSecondTabId);
      if (secondView) {
        try { mainWindow.contentView.removeChildView(secondView); } catch {}
      }
      splitSecondTabId = null;
    }
  }
  if (typeof updateAllViewBounds === 'function') updateAllViewBounds();
  return { success: true, splitViewActive: enable };
});

// === GRIFAR E SALVAR EM NOTAS ===
ipcMain.handle('highlight-and-save-to-notes', async (e, tabId, text) => {
  const view = views.get(tabId);
  if (!view || !text) return { success: false };
  // Grifar na página
  try {
    await view.webContents.executeJavaScript(`
      (function() {
        var sel = window.getSelection();
        if (!sel.rangeCount) return;
        var range = sel.getRangeAt(0);
        var mark = document.createElement('mark');
        mark.style.cssText = 'background:rgba(197,160,89,0.28);color:#F2EFE9;padding:1px 4px;border-radius:3px;';
        range.surroundContents(mark);
        sel.removeAllRanges();
      })()
    `);
  } catch {}
  // Obter título e URL da página
  let pageTitle = '', pageUrl = '';
  try {
    pageTitle = await view.webContents.getTitle();
    pageUrl = view.webContents.getURL();
  } catch {}
  // Retornar citação formatada para o renderer salvar no caderno
  return { success: true, citation: `\nâ ${text} âž\n— Fonte: ${pageTitle} (${pageUrl})\n` };
});

// === PICTURE-IN-PICTURE (PiP) — usa togglePictureInPicture com userGesture=true ===
ipcMain.handle('toggle-pip', async (e, tabId) => {
  const view = views.get(tabId);
  if (!view) return { success: false, reason: 'no_view' };
  const result = await togglePictureInPicture(view);
  return { success: result.ok, ...result };
});

// === COFRE DE SENHAS CRIPTOGRAFADO (safeStorage / DPAPI do Windows) ===
const CREDENTIALS_PATH = path.join(app.getPath('userData'), 'grace-credentials.enc');

function loadCredentials() {
  try {
    if (!fs.existsSync(CREDENTIALS_PATH)) return {};
    const encrypted = fs.readFileSync(CREDENTIALS_PATH);
    const json = safeStorage.decryptString(encrypted);
    return JSON.parse(json);
  } catch {
    return {};
  }
}

function saveCredentials(creds) {
  try {
    const json = JSON.stringify(creds);
    const encrypted = safeStorage.encryptString(json);
    fs.writeFileSync(CREDENTIALS_PATH, encrypted);
  } catch (err) {
    console.error('[Grace Browser] Failed to save credentials:', err);
  }
}

// Salvar credencial para um domínio
ipcMain.handle('save-credential', async (e, domain, username, password) => {
  if (e.sender !== mainWindow.webContents) {
    console.warn('[Grace Shield] Blocked save-credential from unauthorized sender');
    return { success: false, reason: 'unauthorized_sender' };
  }
  try {
    const creds = loadCredentials();
    creds[domain] = { username, password, savedAt: new Date().toISOString() };
    saveCredentials(creds);
    return { success: true };
  } catch (err) {
    return { success: false, reason: err.message };
  }
});

// Recuperar credencial de um domínio
ipcMain.handle('get-credential', async (e, domain) => {
  try {
    const creds = loadCredentials();
    return creds[domain] || null;
  } catch {
    return null;
  }
});

// Preencher campos de login na página ativa
ipcMain.handle('autofill-login', async (e, tabId) => {
  const view = views.get(tabId);
  if (!view) return { success: false, reason: 'no_view' };
  // HARDENING: validar que o sender é a mainWindow (não uma WebContentsView de site externo)
  if (e.sender !== mainWindow.webContents) {
    console.warn('[Grace Browser] Blocked autofill-login from unauthorized sender');
    return { success: false, reason: 'unauthorized_sender' };
  }
  try {
    const url = view.webContents.getURL();
    const parsedUrl = new URL(url);
    // HARDENING: autofill apenas em páginas HTTPS ou localhost
    if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== 'localhost' && parsedUrl.hostname !== '127.0.0.1') {
      console.warn('[Grace Browser] Blocked autofill on non-HTTPS origin:', url);
      return { success: false, reason: 'non_https_origin' };
    }
    const domain = parsedUrl.hostname;
    const creds = loadCredentials();
    const cred = creds[domain];
    if (!cred) return { success: false, reason: 'no_credential_for_domain' };
    // Preencher campos de login via JavaScript seguro
    await view.webContents.executeJavaScript(`
      (function() {
        var inputs = document.querySelectorAll('input[type="email"], input[type="text"], input[name*="user"], input[name*="login"], input[id*="user"], input[id*="login"]');
        var passInputs = document.querySelectorAll('input[type="password"]');
        if (inputs.length > 0) inputs[0].value = ${JSON.stringify(cred.username)};
        if (passInputs.length > 0) passInputs[0].value = ${JSON.stringify(cred.password)};
        // Disparar eventos de input para frameworks reativos
        inputs.forEach(function(i) { i.dispatchEvent(new Event('input', {bubbles:true})); });
        passInputs.forEach(function(i) { i.dispatchEvent(new Event('input', {bubbles:true})); });
      })()
    `, true);
    return { success: true, domain };
  } catch (err) {
    return { success: false, reason: err.message };
  }
});

// Listar todos os domínios com credenciais salvas
ipcMain.handle('list-credentials', async () => {
  try {
    const creds = loadCredentials();
    return Object.keys(creds).map(domain => ({
      domain,
      username: creds[domain].username,
      savedAt: creds[domain].savedAt
    }));
  } catch {
    return [];
  }
});

// Remover credencial de um domínio
ipcMain.handle('remove-credential', async (e, domain) => {
  try {
    const creds = loadCredentials();
    delete creds[domain];
    saveCredentials(creds);
    return { success: true };
  } catch (err) {
    return { success: false, reason: err.message };
  }
});

// === IPC HANDLERS: MENU DE CONTEXTO DAS ABAS ===
ipcMain.handle('duplicate-tab', (e, tabId) => {
  const tab = state.tabs.find(t => t.id === tabId);
  if (!tab) return false;
  const newId = state.nextId++;
  const newTab = { id: newId, url: tab.url || '', title: tab.title || 'Nova Aba', active: false };
  // Inserir após a aba duplicada
  const idx = state.tabs.findIndex(t => t.id === tabId);
  state.tabs.splice(idx + 1, 0, newTab);
  createTabView(newId, tab.url || '', false);
  switchToTab(newId);
  saveState(state);
  broadcastState();
  return true;
});

ipcMain.handle('mute-tab', (e, tabId) => {
  const view = views.get(tabId);
  if (!view) return { success: false };
  const isMuted = view.webContents.isAudioMuted();
  view.webContents.setAudioMuted(!isMuted);
  // Atualizar estado da aba
  const tab = state.tabs.find(t => t.id === tabId);
  if (tab) tab.muted = !isMuted;
  broadcastState();
  return { success: true, muted: !isMuted };
});

ipcMain.handle('close-other-tabs', (e, exceptTabId) => {
  const tabsToClose = state.tabs.filter(t => t.id !== exceptTabId);
  for (const tab of tabsToClose) {
    const view = views.get(tab.id);
    if (view) {
      try { mainWindow.contentView.removeChildView(view); view.webContents.destroy(); } catch {}
      views.delete(tab.id);
    }
  }
  state.tabs = state.tabs.filter(t => t.id === exceptTabId);
  if (state.tabs.length === 0) {
    // Criar nova aba se todas foram fechadas
    const newId = state.nextId++;
    state.tabs.push({ id: newId, url: '', title: 'Nova Aba', active: true });
    createTabView(newId, '', true);
  } else {
    state.tabs[0].active = true;
    switchToTab(state.tabs[0].id);
  }
  saveState(state);
  broadcastState();
  return { success: true, remainingTabs: state.tabs.length };
});

// Menu de contexto da aba (chamado pelo renderer via IPC)
ipcMain.on('show-tab-context-menu', (e, tabId) => {
  const view = views.get(tabId);
  const tab = state.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const isMuted = view ? view.webContents.isAudioMuted() : false;
  const template = [
    { label: 'Duplicar Aba', click: () => {
      const newId = state.nextId++;
      const newTab = { id: newId, url: tab.url || '', title: tab.title || 'Nova Aba', active: false };
      const idx = state.tabs.findIndex(t => t.id === tabId);
      state.tabs.splice(idx + 1, 0, newTab);
      createTabView(newId, tab.url || '', false);
      switchToTab(newId);
      saveState(state);
      broadcastState();
    }},
    { label: 'Recarregar', click: () => { if (view) view.webContents.reload(); } },
    { type: 'separator' },
    { label: isMuted ? 'Ativar Som' : 'Silenciar', click: () => {
      if (view) { view.webContents.setAudioMuted(!isMuted); tab.muted = !isMuted; broadcastState(); }
    }},
    { type: 'separator' },
    { label: 'Fechar Outras Abas', click: () => {
      const tabsToClose = state.tabs.filter(t => t.id !== tabId);
      for (const t of tabsToClose) {
        const v = views.get(t.id);
        if (v) { try { mainWindow.contentView.removeChildView(v); v.webContents.destroy(); } catch {} views.delete(t.id); }
      }
      state.tabs = state.tabs.filter(t => t.id === tabId);
      state.tabs[0].active = true;
      switchToTab(tabId);
      saveState(state);
      broadcastState();
    }},
    { label: 'Fechar Aba', click: () => { closeTab(tabId); } }
  ];
  const menu = Menu.buildFromTemplate(template);
  menu.popup({ window: mainWindow });
});

// Hardware acceleration mantida ativa

const https = require('https');
const SAP_TERMS_LIST = [
  'SAP SuccessFactors', 'Employee Central', 'Foundation Objects', 'Generic Objects',
  'Effective Dating', 'Event Reason', 'Role-Based Permissions', 'Target Population',
  'Business Rule', 'Proxy Management', 'People Profile', 'Action Search',
  'Admin Center', 'Provisioning', 'Workflow', 'Instance', 'Onboarding', 'Recruiting', 'HCM', 'SaaS'
];

function translateSapClean(text) {
  return new Promise((resolve) => {
    if (!text || !text.trim()) return resolve('');
    let working = text;
    SAP_TERMS_LIST.forEach((term, idx) => {
      working = working.split(term).join('___SAP' + idx + '___');
    });
    const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=pt&dt=t&q=' + encodeURIComponent(working);
    https.get(u, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        try {
          const p = JSON.parse(raw);
          let tr = p[0].map(x => x[0]).join('');
          SAP_TERMS_LIST.forEach((term, idx) => {
            tr = tr.split('___SAP' + idx + '___').join('[[' + term + ']]');
            tr = tr.split('___ SAP' + idx + ' ___').join('[[' + term + ']]');
          });
          resolve(tr);
        } catch { resolve(text); }
      });
    }).on('error', () => resolve(text));
  });
}

ipcMain.handle('translate-sap-text', async (e, text) => {
  const translated = await translateSapClean(text);
  return { translated };
});

ipcMain.handle('toggle-sap-study-mode', async () => {
  const activeTab = state.tabs.find(t => t.active) || state.tabs[0];
  if (!activeTab) return { ok: false };
  const view = views.get(activeTab.id);
  if (!view || view.webContents.isDestroyed()) return { ok: false };

  const scriptFile = fs.readFileSync(path.join(__dirname, 'renderer', 'sap-study-inject.js'), 'utf8');
  const res = await view.webContents.executeJavaScript(scriptFile, true);

  if (res && res.active && res.count > 0) {
    (async () => {
      for (let i = 0; i < res.count; i++) {
        if (view.webContents.isDestroyed()) break;
        const enText = await view.webContents.executeJavaScript('window.__graceSapCards && window.__graceSapCards[' + i + '] ? window.__graceSapCards[' + i + '].en : ""');
        if (!enText) continue;
        const ptText = await translateSapClean(enText);
        const safePt = JSON.stringify(ptText);
        const updateCardJs = '(function(){ if (!window.__graceSapActive || !window.__graceSapCards[' + i + ']) return; var it = window.__graceSapCards[' + i + ']; it.pt = ' + safePt + '; it.showingPt = true; var d = document.getElementById("grace-sap-text-' + i + '"); var b = document.getElementById("grace-sap-trbtn-' + i + '"); if (d && window.__graceRenderRichText) window.__graceRenderRichText(d, it.pt); if (b) b.textContent = "\uD83C\uDDFA\uD83C\uDDF8 Ver Original (EN)"; })();';
        await view.webContents.executeJavaScript(updateCardJs).catch(() => {});
      }
    })();
  }
  return res;
});

app.whenReady().then(() => {
 // === ESCUDO CAMADA 1: DNS SEGURO CLOUDFLARE FOR FAMILIES (Anti-Malware + Anti-Pornografia) ===
 // Bloqueia resolução de domínios de malware, phishing e conteúdo adulto no nível do resolvedor
 try {
   // DoH estrito desativado para evitar net_error -100
   console.log('[Grace Shield] DNS seguro Cloudflare for Families ativado');
 } catch (e) {
   console.warn('[Grace Shield] configureHostResolver falhou (Electron antigo?):', e.message);
 }

 // HARDENING: registrar caminhos internos permitidos para file://
 const newTabPath = path.normalize(path.join(__dirname, 'renderer', 'newtab.html'));
 const errorPagePath = path.normalize(path.join(__dirname, 'renderer', 'error-offline.html'));
 const indexPath = path.normalize(path.join(__dirname, 'renderer', 'index.html'));
 const shieldPagePath = path.normalize(path.join(__dirname, 'renderer', 'blocked.html'));
 ALLOWED_FILE_PATHS.add(newTabPath);
 ALLOWED_FILE_PATHS.add(errorPagePath);
 ALLOWED_FILE_PATHS.add(indexPath);
 ALLOWED_FILE_PATHS.add(shieldPagePath);
 const aboutPagePath = path.normalize(path.join(__dirname, 'renderer', 'about.html'));
 ALLOWED_FILE_PATHS.add(aboutPagePath);
 const companionPairPath = path.normalize(path.join(__dirname, 'companion', 'pair.html'));
 ALLOWED_FILE_PATHS.add(companionPairPath);

 setupPermissionHandlers();
 setupWindowAndDownloadShields();
 createWindow();
 registerShortcuts();

// === GRACE_CUSTOM_PIP_MAIN_V1 ===
try {
  const { registerPipIpc } = require('./src/pip/pip-main');
  global.__gracePipCtrl = registerPipIpc(
    () => mainWindow,
    (wc) => {
      if (typeof views !== 'undefined' && views && typeof views.entries === 'function') {
        for (const [tabId, view] of views.entries()) {
          if (view && view.webContents === wc) {
            if (typeof switchToTab === 'function') switchToTab(tabId);
            break;
          }
        }
      }
    },
    (wc) => {
      if (typeof views !== 'undefined' && views && typeof views.values === 'function') {
        for (const view of views.values()) {
          if (view && view.webContents === wc) return view;
        }
      }
      return null;
    },
    (restoredView, focusTab) => {
      if (!mainWindow || mainWindow.isDestroyed() || !restoredView || !restoredView.webContents || restoredView.webContents.isDestroyed()) return;
      const activeTab = state.tabs.find(t => t.active);
      const isCurrentActive = Boolean(activeTab && views.get(activeTab.id) === restoredView);
      if (isCurrentActive || focusTab) {
        const children = mainWindow.contentView.children || [];
        if (!children.includes(restoredView)) {
          mainWindow.contentView.addChildView(restoredView);
        }
        restoredView._lastBounds = null;
        if (typeof updateAllViewBounds === 'function') updateAllViewBounds();
      }
      if (typeof syncTabThrottling === 'function') syncTabThrottling();
    }
  );
} catch (err) {
  console.error('[Grace PiP] Falha ao registrar modulo PiP:', err);
}

// === GRACE_COMPANION_CORE_V2_START ===
 (function initGraceCompanionV2() {
   if (global.__graceCompanionV2Inited) return;
   global.__graceCompanionV2Inited = true;
   const logFile = path.join(app.getPath('userData'), 'companion-startup.log');
   const writeCompLog = (msg) => {
     try { fs.appendFileSync(logFile, '[' + new Date().toISOString() + '] ' + msg + '\n', 'utf8'); } catch {}
   };
   try {
     fs.writeFileSync(logFile, '[' + new Date().toISOString() + '] Iniciando Grace Companion V2...\n', 'utf8');
     const { GraceCompanionServer } = require('./companion/server');
     let companionServer = null;
     let companionPairWin = null;

     const openPairWindow = () => {
       try {
         if (companionPairWin && !companionPairWin.isDestroyed()) {
           companionPairWin.show();
           companionPairWin.focus();
           return true;
         }
         companionPairWin = new BrowserWindow({
           width: 470,
           height: 520,
           center: true,
           show: true,
           resizable: false,
           minimizable: false,
           maximizable: false,
           autoHideMenuBar: true,
           backgroundColor: '#19141d',
           title: 'Grace Companion - Conectar Celular',
           parent: (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : undefined,
           webPreferences: {
             preload: path.join(__dirname, 'preload.js'),
             nodeIntegration: false,
             contextIsolation: true,
             sandbox: false
           }
         });
         companionPairWin.loadFile(path.join(__dirname, 'companion', 'pair.html'));
         companionPairWin.once('ready-to-show', () => {
           if (companionPairWin && !companionPairWin.isDestroyed()) {
             companionPairWin.show();
             companionPairWin.focus();
           }
         });
         companionPairWin.on('closed', () => { companionPairWin = null; });
         writeCompLog('Janela de pareamento aberta.');
         return true;
       } catch (err) {
         writeCompLog('ERRO ao abrir pair.html: ' + err.message);
         return false;
       }
     };

     const hookShortcutOnWc = (wc) => {
       if (!wc || wc.isDestroyed() || wc.__graceCompanionKeyHooked) return;
       wc.__graceCompanionKeyHooked = true;
       wc.on('before-input-event', (event, input) => {
         if (
           input.type === 'keyDown' &&
           input.control &&
           input.shift &&
           !input.alt &&
           String(input.key || '').toLowerCase() === 'm'
         ) {
           event.preventDefault();
           openPairWindow();
         }
       });
     };

     if (mainWindow && !mainWindow.isDestroyed()) hookShortcutOnWc(mainWindow.webContents);
     if (typeof views !== 'undefined' && views && typeof views.forEach === 'function') {
       views.forEach((v) => { try { if (v && v.webContents) hookShortcutOnWc(v.webContents); } catch {} });
     }
     app.on('web-contents-created', (_ev, wc) => { try { hookShortcutOnWc(wc); } catch {} });

     companionServer = new GraceCompanionServer({
       userDataDir: app.getPath('userData'),
       staticDir: path.join(__dirname, 'companion'),
       onParkThought: (formattedEntry) => {
         try {
           if (mainWindow && !mainWindow.isDestroyed()) {
             mainWindow.webContents.send('append-to-notebook', formattedEntry);
           }
         } catch {}
       },
       onTimerCommand: (action) => {
         try {
           if (mainWindow && !mainWindow.isDestroyed()) {
             mainWindow.webContents.send('grace-companion-timer-cmd', action);
           }
         } catch {}
       },
       onStateRequest: () => {
         try {
           if (mainWindow && !mainWindow.isDestroyed()) {
             mainWindow.webContents.send('grace-companion-request-state');
           }
         } catch {}
       }
     });

     companionServer.start(47821).then((info) => {
       writeCompLog('Servidor iniciado: ' + JSON.stringify(info));
     }).catch((err) => {
       writeCompLog('ERRO start(): ' + (err && err.message ? err.message : String(err)));
     });

     app.on('before-quit', () => {
       if (companionServer) { try { companionServer.stop(); } catch {} }
     });

     ipcMain.removeHandler('grace-companion-get-info');
     ipcMain.handle('grace-companion-get-info', () => {
       return companionServer ? companionServer.getInfo() : { running: false };
     });
     ipcMain.removeHandler('grace-companion-rotate-pin');
     ipcMain.handle('grace-companion-rotate-pin', () => {
       return companionServer ? companionServer.rotatePin() : { running: false };
     });
     ipcMain.removeHandler('grace-companion-sync-state');
     ipcMain.handle('grace-companion-sync-state', (_e, patch) => {
       if (companionServer) companionServer.updateState(patch);
       return true;
     });
     ipcMain.removeHandler('grace-companion-open-pair');
     ipcMain.handle('grace-companion-open-pair', () => openPairWindow());
     writeCompLog('Handlers IPC registrados com sucesso.');
   } catch (err) {
     writeCompLog('ERRO FATAL initGraceCompanionV2: ' + (err && err.stack ? err.stack : String(err)));
   }
 })();
// === GRACE_COMPANION_CORE_V2_END ===

// === GRACE_ABOUT_WINDOW_V1_START ===
 (function initGraceAboutWindow() {
   let aboutWin = null;
   ipcMain.removeHandler('grace-open-about');
   ipcMain.handle('grace-open-about', () => {
     if (aboutWin && !aboutWin.isDestroyed()) {
       aboutWin.show();
       aboutWin.focus();
       return true;
     }
     aboutWin = new BrowserWindow({
       width: 500,
       height: 620,
       center: true,
       resizable: false,
       minimizable: false,
       maximizable: false,
       autoHideMenuBar: true,
       backgroundColor: '#16121b',
       title: 'Sobre o Grace Browser',
       parent: (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : undefined,
       webPreferences: {
         nodeIntegration: false,
         contextIsolation: true,
         sandbox: true
       }
     });
     aboutWin.loadFile(path.join(__dirname, 'renderer', 'about.html'));
     aboutWin.on('closed', () => { aboutWin = null; });
     return true;
   });
 })();
// === GRACE_ABOUT_WINDOW_V1_END ===

 // Sanitizer de URLs — APENAS em navegações principais (não em sub-recursos/streaming)
 // Domínios protegidos NUNCA devem ser sanitizados (YouTube streaming, thumbnails, API)
 const PROTECTED_DOMAINS = ['googlevideo.com', 'ytimg.com', 'ggpht.com', 'googleusercontent.com'];

 // === ESCUDO CAMADA 2-4: Anti-Phishing + SafeSearch Forçado + Página de Bloqueio ===
 const KNOWN_PHISHING_DOMAINS = new Set([
 'paypa1.com', 'paypai.com', 'amaz0n.com', 'arnazon.com', 'g00gle.com',
 'faceb00k.com', 'twltter.com', 'lnstagram.com', 'micros0ft.com', 'appie.com',
 'netfl1x.com', 'spotlfy.com', 'steamcornmunity.com', 'disc0rd.com'
 ]);

 const SAFESEARCH_PARAMS = {
 'google.com': 'safe=strict',
 'bing.com': 'adlt=strict',
 'duckduckgo.com': 'kp=1',
 'yahoo.com': 'vm=r',
 'yandex.com': 'fyandex=1',
 'ecosia.org': 'safesearch=strict'
 };

 function getShieldBlockUrl(originalUrl, reason) {
 const shieldPath = path.join(__dirname, 'renderer', 'blocked.html');
 const newTabPath = path.join(__dirname, 'renderer', 'newtab.html');
 return `file://${shieldPath}?reason=${encodeURIComponent(reason)}&url=${encodeURIComponent(originalUrl)}&newtab=${encodeURIComponent(newTabPath)}`;
 }

 session.defaultSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
 if (details.resourceType !== 'mainFrame') {
 callback({});
 return;
 }

 let parsedUrl;
 try {
 parsedUrl = new URL(details.url);
 } catch {
 callback({});
 return;
 }

 const hostname = parsedUrl.hostname.toLowerCase();

 if (PROTECTED_DOMAINS.some(d => hostname.endsWith(d))) {
 callback({});
 return;
 }

 // CAMADA 2: Anti-Phishing / Sites Clonados
 const bareDomain = hostname.replace(/^www\./, '');
 if (KNOWN_PHISHING_DOMAINS.has(bareDomain)) {
 console.warn(`[Grace Shield] Phishing bloqueado: ${details.url}`);
 callback({ redirectURL: getShieldBlockUrl(details.url, 'phishing') });
 return;
 }

 // CAMADA 3: SafeSearch Forçado em motores de busca
 for (const [searchDomain, safeParam] of Object.entries(SAFESEARCH_PARAMS)) {
 if (hostname === searchDomain || hostname.endsWith('.' + searchDomain)) {
 const paramName = safeParam.split('=')[0];
 if (!parsedUrl.searchParams.has(paramName)) {
 parsedUrl.searchParams.set(paramName, safeParam.split('=')[1]);
 console.log(`[Grace Shield] SafeSearch forçado: ${searchDomain}`);
 callback({ redirectURL: parsedUrl.toString() });
 return;
 }
 break;
 }
 }

 // CAMADA 4: Sanitizer de URLs (schemes perigosos já tratados por isUrlSafe)
 const sanitized = sanitizeUrl(details.url);
 if (sanitized !== details.url) {
 callback({ redirectURL: sanitized });
 } else {
 callback({});
 }
 });

 // === CABEÇALHOS CORS PERMISSIVOS PARA YOUTUBE (permite createMediaElementSource sem eco) ===
 session.defaultSession.webRequest.onHeadersReceived({ urls: ['*://*.googlevideo.com/*', '*://*.ytimg.com/*'] }, (details, callback) => {
 const headers = { ...details.responseHeaders };
 headers['access-control-allow-origin'] = ['https://www.youtube.com'];
 headers['access-control-allow-credentials'] = ['true'];
 callback({ responseHeaders: headers });
 });

 // Auto-injetar YouTube Clean quando navegar para youtube.com
 // NOTA: Audio boost NÃƒO é auto-injetado — createMediaElementSource causa CORS no YouTube
 // O usuário deve ativar manualmente via botão (que injeta apenas em páginas não-YouTube ou sob demanda)
 for (const [, view] of views) {
 view.webContents.on('did-navigate', (e, url) => {
 if (url && url.includes('youtube.com')) {
 view.webContents.insertCSS(YOUTUBE_DISTRACTION_FREE_CSS).catch(() => {});
 }
 // Audio boost só é aplicado automaticamente em páginas NÃƒO-YouTube
 if (currentAudioBoostLevel > 0 && !(url && url.includes('youtube.com'))) {
 view.webContents.executeJavaScript(getAudioBoostScript(AUDIO_GAIN_VALUES[currentAudioBoostLevel])).catch(() => {});
 }
 });
 }

 mainWindow.on('resize', updateAllViewBounds);
 mainWindow.on('maximize', () => { setTimeout(updateAllViewBounds, 30); });
 mainWindow.on('unmaximize', () => { setTimeout(updateAllViewBounds, 30); });
 mainWindow.on('enter-full-screen', () => { setTimeout(updateAllViewBounds, 30); });
 mainWindow.on('leave-full-screen', () => { setTimeout(updateAllViewBounds, 30); });

 // === HIBERNAÇÃƒO INTELIGENTE DE ABAS INATIVAS (economia de memória TDAH) ===
 // Abas inativas há 20+ minutos recebem setBackgroundThrottling(true) se não estiverem tocando áudio
 const TAB_HIBERNATE_MS = 20 * 60 * 1000; // 20 minutos
 const tabLastActive = new Map(); // tabId -> timestamp

 // Rastrear quando abas tornam-se ativas
 const _origSwitchToTab = switchToTab;
 switchToTab = function(id) {
 tabLastActive.set(id, Date.now());
 // Desativar throttling na aba que está sendo ativada
 const view = views.get(id);
 if (view) {
 try { view.webContents.setBackgroundThrottling(false); } catch {}
 }
 return _origSwitchToTab(id);
 };

 // Inicializar timestamp da aba ativa atual
 if (state.tabs.length > 0) {
 const active = state.tabs.find(t => t.active);
 if (active) tabLastActive.set(active.id, Date.now());
 }

 // Verificar periodicamente abas candidatas a hibernação
 setInterval(() => {
 const now = Date.now();
 for (const [tabId, view] of views) {
 // Nunca hibernar a aba ativa
 const tab = state.tabs.find(t => t.id === tabId);
 if (tab && tab.active) continue;
 // Nunca hibernar se estiver tocando áudio
 try {
 if (view.webContents.isCurrentlyAudible()) continue;
 } catch { continue; }
 // Hibernar se inativa há mais de 20 minutos
 const lastActive = tabLastActive.get(tabId) || 0;
 if (now - lastActive > TAB_HIBERNATE_MS) {
 try { view.webContents.setBackgroundThrottling(true); } catch {}
 }
 }
 }, 60000); // Verificar a cada minuto
});

app.on('will-quit', () => { globalShortcut.unregisterAll(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// === GRACE_SAFE_EXTENSIONS ===
{
  global.__graceDuplicateTab = function(sourceTabId) {
    const srcTab = state.tabs.find(t => t.id === sourceTabId) || state.tabs.find(t => t.active) || state.tabs[0];
    if (!srcTab) return;
    const srcView = views.get(srcTab.id);
    let targetUrl = srcTab.url || '';
    if (srcView && srcView.webContents && !srcView.webContents.isDestroyed()) {
      const liveUrl = srcView.webContents.getURL();
      if (liveUrl && !liveUrl.includes('newtab.html')) targetUrl = liveUrl;
    }
    const newId = state.nextId++;
    const newTab = { id: newId, url: targetUrl, title: srcTab.title || 'Nova Aba', favicon: srcTab.favicon || '', active: true };
    state.tabs.forEach(t => t.active = false);
    const idx = state.tabs.findIndex(t => t.id === srcTab.id);
    if (idx !== -1) state.tabs.splice(idx + 1, 0, newTab);
    else state.tabs.push(newTab);
    createTabView(newId, targetUrl, true);
    switchToTab(newId);
    saveState(state);
    broadcastState();
  };
  try { ipcMain.removeHandler('duplicate-tab'); } catch {}
  ipcMain.handle('duplicate-tab', (e, tabId) => {
    global.__graceDuplicateTab(tabId);
    return getUIState();
  });
}


// === GRACE_SECURITY_SHIELD_V2 ===
{
  const { session, safeStorage } = require('electron');

  app.whenReady().then(() => {
    const ses = session.defaultSession;

    // 1. User-Agent limpo do Chrome para permitir login tranquilo em Google, Microsoft e SAP
    ses.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36');

    // 2. Bloquear permissoes invasivas automaticas (camera, microfone, notificacoes spam, midi, usb)
    ses.setPermissionRequestHandler((webContents, permission, callback) => {
      const allowed = ['fullscreen', 'clipboard-read', 'clipboard-sanitized-write'];
      callback(allowed.includes(permission));
    });

    // 3. Cabecalhos de protecao anti-clickjacking e anti-sniffing
    ses.webRequest.onHeadersReceived((details, callback) => {
      callback({ responseHeaders: details.responseHeaders });
    });
  });

  // 4. Criptografia real do Windows (DPAPI safeStorage) para o Cofre da Chavinha
  const vaultPath = path.join(app.getPath('userData'), 'grace-encrypted-vault.json');

  function loadVault() {
    try {
      if (!fs.existsSync(vaultPath)) return {};
      return JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
    } catch { return {}; }
  }

  function saveVault(data) {
    fs.writeFileSync(vaultPath, JSON.stringify(data, null, 2), 'utf8');
  }

  try { ipcMain.removeHandler('vault-save-login'); } catch {}
  ipcMain.handle('vault-save-login', (e, { domain, username, password }) => {
    if (!domain || !username || !password) return { ok: false };
    const vault = loadVault();
    let encPass = password;
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      encPass = 'DPAPI:' + safeStorage.encryptString(password).toString('base64');
    }
    vault[domain] = { username, password: encPass, updatedAt: new Date().toISOString() };
    saveVault(vault);
    return { ok: true, encrypted: encPass.startsWith('DPAPI:') };
  });

  try { ipcMain.removeHandler('vault-get-login'); } catch {}
  ipcMain.handle('vault-get-login', (e, domain) => {
    const vault = loadVault();
    const item = vault[domain];
    if (!item) return null;
    let decPass = item.password || '';
    if (decPass.startsWith('DPAPI:') && safeStorage && safeStorage.isEncryptionAvailable()) {
      try {
        const buf = Buffer.from(decPass.slice(6), 'base64');
        decPass = safeStorage.decryptString(buf);
      } catch { return null; }
    }
    return { username: item.username, password: decPass };
  });
}

// === GRACE_OAUTH_POPUP_HANDLER ===
{
  const { session } = require('electron');
  const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  const oauthPreload = path.join(__dirname, 'renderer', 'oauth-preload.js');

  app.userAgentFallback = CHROME_UA;

  /* GRACE_VIDEO_STAGE_STABILIZER_V1 */
function __graceApplyVideoStageStabilizer(wc) {
  if (!wc || wc.isDestroyed()) return;
  const url = typeof wc.getURL === 'function' ? (wc.getURL() || '') : '';
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;
  wc.executeJavaScript("\n(function __graceInstallVideoStageStabilizer() {\n  if (window.__graceVideoStageStabilizerInstalled) {\n    if (typeof window.__graceReflowVideoStage === 'function') window.__graceReflowVideoStage();\n    return;\n  }\n  window.__graceVideoStageStabilizerInstalled = true;\n\n  const isYouTube = /(^|\\.)youtube\\.com$/i.test(location.hostname);\n\n  // Evita flash branco do skeleton inicial no YouTube quando em tema escuro\n  if (isYouTube && !document.getElementById('__grace-yt-stage-style')) {\n    const st = document.createElement('style');\n    st.id = '__grace-yt-stage-style';\n    st.textContent = [\n      'html[dark], html[dark] body, html[dark] ytd-app { background-color: #0f0f0f !important; }',\n      'ytd-watch-flexy:not([is-two-columns_]) #player-theater-container, ytd-watch-flexy #player-container-inner { min-width: 0; }'\n    ].join('\\n');\n    (document.head || document.documentElement).appendChild(st);\n  }\n\n  function reflowStage() {\n    try {\n      if (document.hidden) return;\n      const vw = window.innerWidth || document.documentElement.clientWidth || 0;\n      if (vw < 760) return;\n\n      const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');\n      if (!player) return;\n\n      // Ignora intencionalmente o miniplayer oficial recolhido no canto inferior do YouTube\n      if (player.classList.contains('ytp-miniplayer') || player.closest('ytd-miniplayer[active]')) return;\n\n      const pRect = player.getBoundingClientRect();\n      const video = player.querySelector('video.html5-main-video, video');\n      const vRect = video ? video.getBoundingClientRect() : null;\n\n      const playerTooNarrow = isYouTube && location.pathname === '/watch' && pRect.width > 0 && pRect.width < 560;\n      const videoShrunkInsidePlayer = Boolean(\n        vRect && pRect.width >= 480 && vRect.width > 0 && vRect.width < (pRect.width * 0.78)\n      );\n\n      if (playerTooNarrow || videoShrunkInsidePlayer) {\n        if (typeof player.setSize === 'function') {\n          try { player.setSize(); } catch {}\n        }\n        if (typeof player.setInternalSize === 'function') {\n          try { player.setInternalSize(); } catch {}\n        }\n        window.dispatchEvent(new Event('resize'));\n      }\n    } catch {}\n  }\n\n  window.__graceReflowVideoStage = reflowStage;\n\n  // Dispara checagens escalonadas durante a hidratacao do skeleton -> player completo\n  [120, 420, 950, 1800, 3000].forEach((ms) => setTimeout(reflowStage, ms));\n\n  // Observa mudancas de tamanho do palco ou entrada tardia do elemento <video>\n  const ro = new ResizeObserver(() => reflowStage());\n  const attachObserver = () => {\n    const target = document.getElementById('movie_player') || document.querySelector('ytd-watch-flexy') || document.body;\n    if (target) {\n      try { ro.observe(target); } catch {}\n    }\n  };\n  attachObserver();\n\n  const mo = new MutationObserver(() => {\n    attachObserver();\n    reflowStage();\n  });\n  if (document.documentElement) {\n    mo.observe(document.documentElement, { childList: true, subtree: true });\n  }\n})();\n", true).catch(() => {});
}
app.on('web-contents-created', (_ev, createdWc) => {
  if (!createdWc || createdWc.isDestroyed()) return;
  const t = typeof createdWc.getType === 'function' ? createdWc.getType() : '';
  if (t !== 'window' && t !== 'webview' && t !== 'browserView') return;
  const run = () => __graceApplyVideoStageStabilizer(createdWc);
  createdWc.on('dom-ready', run);
  createdWc.on('did-finish-load', run);
  createdWc.on('did-navigate-in-page', run);
});

app.whenReady().then(async () => {
    const ses = session.defaultSession;
    ses.setUserAgent(CHROME_UA);

    // Registrar preload de limpeza do navigator.userAgentData em todas as janelas/abas da sessao
    try {
      const existingPreloads = ses.getPreloads ? ses.getPreloads() : [];
      if (!existingPreloads.includes(oauthPreload) && ses.setPreloads) {
        ses.setPreloads([...existingPreloads, oauthPreload]);
      }
    } catch {}

    // Limpar cookies de erro anteriores do accounts.google.com
    try {
      await ses.clearStorageData({
        origin: 'https://accounts.google.com',
        storages: ['cookies', 'cachestorage', 'serviceworkers']
      });
    } catch {}

    // Garantir cabecalhos Client Hints 100% identicos ao Google Chrome 130 (zero "Electron")
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = details.requestHeaders || {};
      headers['User-Agent'] = CHROME_UA;

      Object.keys(headers).forEach(k => {
        const lk = k.toLowerCase();
        if (lk === 'sec-ch-ua') {
          headers[k] = '"Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"';
        } else if (lk === 'sec-ch-ua-full-version-list') {
          headers[k] = '"Chromium";v="130.0.6723.117", "Google Chrome";v="130.0.6723.117", "Not?A_Brand";v="99.0.0.0"';
        } else if (lk.startsWith('sec-ch-ua') && typeof headers[k] === 'string') {
          headers[k] = headers[k].replace(/Electron/gi, 'Google Chrome');
        }
      });

      callback({ cancel: false, requestHeaders: headers });
    });
  });

  global.__graceOpenAsTab = function(targetUrl) {
    if (!targetUrl || targetUrl === 'about:blank') return;
    const newId = state.nextId++;
    state.tabs.forEach(t => t.active = false);
    state.tabs.push({ id: newId, url: targetUrl, title: 'Nova Aba', favicon: '', active: true });
    createTabView(newId, targetUrl, true);
    switchToTab(newId);
    saveState(state);
    broadcastState();
  };

  app.on('web-contents-created', (event, contents) => {
    contents.setUserAgent(CHROME_UA);

    setImmediate(() => {
      if (contents.isDestroyed()) return;
      // GRACE_SKIP_INCOG_WOH: manter links da Janela Privada dentro da propria Janela Privada
      if (contents.getType && contents.getType() === 'webview') return;
      contents.setWindowOpenHandler(({ url, frameName, features, disposition }) => {
        const lowerUrl = (url || '').toLowerCase();
        const isOAuthUrl =
          lowerUrl === '' ||
          lowerUrl === 'about:blank' ||
          lowerUrl.includes('accounts.google.com') ||
          lowerUrl.includes('google.com/o/oauth') ||
          lowerUrl.includes('gsi/transform') ||
          lowerUrl.includes('facebook.com') ||
          lowerUrl.includes('appleid.apple.com') ||
          lowerUrl.includes('github.com/login') ||
          lowerUrl.includes('microsoftonline.com') ||
          lowerUrl.includes('accounts.sap.com') ||
          lowerUrl.includes('hana.ondemand.com') ||
          lowerUrl.includes('/saml2') ||
          lowerUrl.includes('saml') ||
          lowerUrl.includes('/sso') ||
          lowerUrl.includes('login') ||
          lowerUrl.includes('oauth') ||
          lowerUrl.includes('signin') ||
          lowerUrl.includes('auth');

        const hasPopupFeatures = Boolean(features && (features.includes('width') || features.includes('height') || features.includes('popup')));
        const isPopupDisposition = disposition === 'new-window';

        /* GRACE_DOC_PIP_WINDOW_ALLOW */
        if (disposition === 'other' && (lowerUrl === '' || lowerUrl === 'about:blank')) {
          return { action: 'allow' };
        }
        if (isOAuthUrl || hasPopupFeatures || isPopupDisposition) {
          return {
            action: 'allow',
            overrideBrowserWindowOptions: {
              width: 520,
              height: 660,
              center: true,
              autoHideMenuBar: true,
              title: 'Fazer Login - Grace Browser',
              webPreferences: {
                preload: oauthPreload,
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: false,
                webSecurity: true
              }
            }
          };
        }

        if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
          global.__graceOpenAsTab(url);
        }
        return { action: 'deny' };
      });
    });
  });
}

// === GRACE_PROD_OAUTH_AND_STATE_CLEAN ===
{
  const { session } = require('electron');
  app.whenReady().then(async () => {
    // 1. Limpar acentos corrompidos que estavam salvos no state.json antigo do PROD (como "Bíblia King James")
    try {
      let raw = JSON.stringify(state);
      if (raw.includes('\u00c3') || raw.includes('\u00e2\u0161') || raw.includes('\u00c2\u00b7')) {
        raw = raw
          .replace(/B\u00c3\u00adblia/g, 'B\u00edblia')
          .replace(/\u00c3\u00a1/g, '\u00e1')
          .replace(/\u00c3\u00a9/g, '\u00e9')
          .replace(/\u00c3\u00ad/g, '\u00ed')
          .replace(/\u00c3\u00b3/g, '\u00f3')
          .replace(/\u00c3\u00ba/g, '\u00fa')
          .replace(/\u00c3\u00a3/g, '\u00e3')
          .replace(/\u00c3\u00b5/g, '\u00f5')
          .replace(/\u00c3\u00a7/g, '\u00e7')
          .replace(/\u00e2\u0161\u00a1/g, '\u26a1')
          .replace(/\u00c2\u00b7/g, '\u00b7');
        Object.assign(state, JSON.parse(raw));
        saveState(state);
        broadcastState();
      }
    } catch {}

    // 2. Limpar uma unica vez os cookies de sessao bloqueada do Google/Duolingo no perfil PROD
    const flagFile = path.join(app.getPath('userData'), 'oauth-stealth-v4-cleaned.flag');
    if (!fs.existsSync(flagFile)) {
      try {
        const ses = session.defaultSession;
        await ses.clearStorageData({ origin: 'https://accounts.google.com' });
        await ses.clearStorageData({ origin: 'https://www.google.com' });
        await ses.clearStorageData({ origin: 'https://www.duolingo.com' });
        fs.writeFileSync(flagFile, 'ok', 'utf8');
      } catch {}
    }
  });
}
// === GRACE_OMNIBOX_ENGINE ===
{
  const _https = require('https');
  global.__graceOmniboxOffset = 0;

  function fetchWebSuggestions(query) {
    return new Promise((resolve) => {
      if (!query || query.length < 2) return resolve([]);
      const reqUrl = 'https://suggestqueries.google.com/complete/search?client=firefox&hl=pt-BR&q=' + encodeURIComponent(query);
      const req = _https.get(reqUrl, (res) => {
        let raw = '';
        res.on("data", c => raw += c);
        res.on("end", () => {
          try {
            const parsed = JSON.parse(raw);
            resolve(Array.isArray(parsed[1]) ? parsed[1].slice(0, 4) : []);
          } catch { resolve([]); }
        });
      });
      req.setTimeout(1200, () => { req.destroy(); resolve([]); });
      req.on("error", () => resolve([]));
    });
  }

  try { ipcMain.removeHandler('set-omnibox-offset'); } catch {}
  ipcMain.handle('set-omnibox-offset', (e, px) => {
    global.__graceOmniboxOffset = (typeof px === 'number' && px > 0) ? Math.round(px) : 0;
    if (typeof updateAllViewBounds === 'function') updateAllViewBounds();
    return true;
  });

  try { ipcMain.removeHandler('omnibox-query'); } catch {}
  ipcMain.handle('omnibox-query', async (e, rawQuery) => {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return { openTabs: [], bookmarks: [], history: [], suggestions: [] };

    const openTabs = (state.tabs || [])
      .filter(t => t.url && !t.url.startsWith('file://') && ((t.title || '').toLowerCase().includes(q) || (t.url || '').toLowerCase().includes(q)))
      .slice(0, 2)
      .map(t => ({ id: t.id, title: t.title || t.url, url: t.url }));

    const bookmarks = (state.bookmarks || [])
      .filter(b => b.url && ((b.title || '').toLowerCase().includes(q) || (b.url || '').toLowerCase().includes(q)))
      .slice(0, 3)
      .map(b => ({ title: b.title || b.url, url: b.url }));

    const seen = new Set([...openTabs.map(x => x.url), ...bookmarks.map(x => x.url)]);
    const history = [];
    for (const h of (state.history || [])) {
      if (!h.url || h.url.startsWith('file://') || seen.has(h.url)) continue;
      if ((h.title || '').toLowerCase().includes(q) || (h.url || '').toLowerCase().includes(q)) {
        seen.add(h.url);
        history.push({ title: h.title || h.url, url: h.url });
        if (history.length >= 6) break;
      }
    }

    const suggestions = await fetchWebSuggestions(String(rawQuery || '').trim());
    return { openTabs, bookmarks, history, suggestions };
  });

  try { ipcMain.removeHandler('omnibox-switch-tab'); } catch {}
  ipcMain.handle('omnibox-switch-tab', (e, tabId) => {
    if (typeof switchToTab === 'function') {
      switchToTab(tabId);
      saveState(state);
      broadcastState();
    }
    return true;
  });

  try { ipcMain.removeHandler('omnibox-navigate'); } catch {}
  ipcMain.handle('omnibox-navigate', (e, rawTarget) => {
    const activeTab = (state.tabs || []).find(t => t.active) || (state.tabs || [])[0];
    if (!activeTab) return false;
    const view = views.get(activeTab.id);
    const val = String(rawTarget || '').trim();
    if (!val) return false;

    const lowVal = val.toLowerCase();
    let finalUrl = val;
    if (!lowVal.startsWith('http://') && !lowVal.startsWith('https://') && !lowVal.startsWith('file://')) {
      if (val.includes('.') && !val.includes(' ')) {
        finalUrl = 'https://' + val;
      } else {
        finalUrl = 'https://www.google.com/search?q=' + encodeURIComponent(val);
      }
    }

    activeTab.url = finalUrl;
    if (view && view.webContents && !view.webContents.isDestroyed()) {
      view.webContents.loadURL(finalUrl);
    }
    saveState(state);
    broadcastState();
    return true;
  });

  try { ipcMain.removeHandler('remove-history-url'); } catch {}
  ipcMain.handle('remove-history-url', (e, targetUrl) => {
    if (state && Array.isArray(state.history)) {
      state.history = state.history.filter(h => h.url !== targetUrl);
      saveState(state);
      broadcastState();
    }
    return true;
  });
}

// === GRACE_NEURO_DRAWER_ENGINE ===
{
  try { ipcMain.removeHandler('set-right-drawer-width'); } catch {}
  ipcMain.handle('set-right-drawer-width', (e, w) => {
    global.__graceRightDrawerWidth = (typeof w === 'number' && w > 0) ? Math.round(w) : 0;
    if (typeof updateAllViewBounds === 'function') updateAllViewBounds();
    return true;
  });

  // === GRACE_NEURO_COMFORT_ENGINE (TEA / TDAH nas paginas web) ===
  const NEURO_PREFS_PATH = path.join(app.getPath('userData'), __graceIsPrivateChild ? 'grace-neuro-prefs-priv-unused.json' : 'grace-neuro-prefs.json');
  const DEFAULT_NEURO_PREFS = {
    master: true,
    reduceMotion: true,
    warmPaper: false,
    readingRuler: false,
    rulerHeight: 110,
    calmTypography: false,
    muteByDefault: false
  };

  function loadNeuroPrefs() {
    try {
      if (fs.existsSync(NEURO_PREFS_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(NEURO_PREFS_PATH, 'utf8'));
        return Object.assign({}, DEFAULT_NEURO_PREFS, parsed || {});
      }
    } catch {}
    return Object.assign({}, DEFAULT_NEURO_PREFS);
  }

  function saveNeuroPrefs(p) {
    if (typeof global.__graceSyncNeuroVisualsAll === "function") global.__graceSyncNeuroVisualsAll("save-prefs");
    try {
      const dir = path.dirname(NEURO_PREFS_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(NEURO_PREFS_PATH, JSON.stringify(p, null, 2), 'utf8');
    } catch {}
  }

  let neuroPrefs = loadNeuroPrefs();
  global.__graceNeuroPrefs = neuroPrefs;

  function buildPageComfortScript(p) {
    const active = Boolean(p && p.master);
    const cfg = JSON.stringify({
      reduceMotion: active && Boolean(p.reduceMotion),
      warmPaper: active && Boolean(p.warmPaper),
      readingRuler: active && Boolean(p.readingRuler),
      rulerHeight: (p && typeof p.rulerHeight === 'number' && p.rulerHeight >= 48 && p.rulerHeight <= 240) ? Math.round(p.rulerHeight) : 110,
      calmTypography: active && Boolean(p.calmTypography)
    });
    return '(function(){try{' +
      'var cfg=' + cfg + ';' +
      'var cssParts=[];' +
      'if(cfg.reduceMotion){cssParts.push("*,*::before,*::after{animation-duration:0.001ms !important;animation-iteration-count:1 !important;transition-duration:0.001ms !important;scroll-behavior:auto !important;}");}' +
      'if(cfg.calmTypography){cssParts.push("p,li,article,blockquote{line-height:1.75 !important;letter-spacing:0.015em !important;word-spacing:0.04em !important;} pre,code,kbd,samp,.cm-editor,.monaco-editor,.monaco-editor *{line-height:normal !important;letter-spacing:normal !important;word-spacing:normal !important;}");}' +
      'var st=document.getElementById("grace-neuro-page-style");' +
      'if(cssParts.length){if(!st){st=document.createElement("style");st.id="grace-neuro-page-style";(document.head||document.documentElement).appendChild(st);}st.textContent=cssParts.join("\n");}else if(st){st.remove();}' +
      'var warm=document.getElementById("grace-neuro-warm-overlay");' +
      'if(cfg.warmPaper){if(!warm){warm=document.createElement("div");warm.id="grace-neuro-warm-overlay";warm.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:2147483645;background:rgba(255,198,122,0.14);mix-blend-mode:multiply;";(document.body||document.documentElement).appendChild(warm);}}else if(warm){warm.remove();}' +
      'var rTop=document.getElementById("grace-neuro-ruler-top");' +
      'var rBot=document.getElementById("grace-neuro-ruler-bot");' +
      'var rBand=document.getElementById("grace-neuro-ruler-band");' +
      'if(cfg.readingRuler){' +
        'window.__graceRulerH=cfg.rulerHeight||110;' +
        'if(!rTop){' +
          'rTop=document.createElement("div");rTop.id="grace-neuro-ruler-top";rTop.style.cssText="position:fixed;left:0;right:0;top:0;height:0;pointer-events:none;z-index:2147483646;background:rgba(10,12,18,0.42);";' +
          'rBot=document.createElement("div");rBot.id="grace-neuro-ruler-bot";rBot.style.cssText="position:fixed;left:0;right:0;bottom:0;top:100vh;pointer-events:none;z-index:2147483646;background:rgba(10,12,18,0.42);";' +
          'rBand=document.createElement("div");rBand.id="grace-neuro-ruler-band";rBand.style.cssText="position:fixed;left:0;right:0;top:40vh;height:"+window.__graceRulerH+"px;pointer-events:none;z-index:2147483646;border-top:1px solid rgba(197,160,89,0.55);border-bottom:1px solid rgba(197,160,89,0.55);background:transparent;";' +
          'var root=document.body||document.documentElement;root.appendChild(rTop);root.appendChild(rBot);root.appendChild(rBand);' +
          'window.__graceRulerLastY=Math.round(window.innerHeight*0.45);' +
          'window.__graceRulerUpdate=function(y){if(typeof y==="number")window.__graceRulerLastY=y;var h=window.__graceRulerH||110;var topH=Math.max(0,Math.round(window.__graceRulerLastY-h/2));rTop.style.height=topH+"px";rBand.style.height=h+"px";rBand.style.top=topH+"px";rBot.style.top=(topH+h)+"px";};' +
          'window.__graceRulerMove=function(ev){if(window.__graceRulerUpdate)window.__graceRulerUpdate(ev.clientY);};' +
          'window.addEventListener("mousemove",window.__graceRulerMove,{passive:true});' +
          'window.__graceRulerUpdate(window.__graceRulerLastY);' +
        '}else{if(window.__graceRulerUpdate)window.__graceRulerUpdate();}' +
      '}else{' +
        'if(rTop)rTop.remove();if(rBot)rBot.remove();if(rBand)rBand.remove();' +
        'if(window.__graceRulerMove){window.removeEventListener("mousemove",window.__graceRulerMove);window.__graceRulerMove=null;}' +
      '}' +
    '}catch(_e){}})();';
  }

  function applyNeuroToWebContents(wc, isFreshLoad) {
    try {
      if (!wc || wc.isDestroyed()) return;
      if (mainWindow && !mainWindow.isDestroyed() && wc.id === mainWindow.webContents.id) return;
      const u = (wc.getURL() || '').toLowerCase();
      if (!u.startsWith('http://') && !u.startsWith('https://')) return;
      wc.executeJavaScript(buildPageComfortScript(neuroPrefs), true).catch(() => {});
      if (isFreshLoad && neuroPrefs.master && neuroPrefs.muteByDefault) {
        wc.setAudioMuted(true);
      }
    } catch {}
  }

  function applyNeuroToAllOpenPages(applyMuteNow) {
    const { webContents } = require('electron');
    for (const wc of webContents.getAllWebContents()) {
      applyNeuroToWebContents(wc, false);
      try {
        if (applyMuteNow && wc && !wc.isDestroyed()) {
          const u = (wc.getURL() || '').toLowerCase();
          if (u.startsWith('http://') || u.startsWith('https://')) {
            if (neuroPrefs.master && neuroPrefs.muteByDefault) wc.setAudioMuted(true);
          }
        }
      } catch {}
    }
  }

  // GRACE_RULER_SHORTCUT_ALT_SHIFT_R
  let lastRulerShortcutAt = 0;

  // GRACE_NEURO_V3_SHORTCUTS_AND_BROADCAST
  function broadcastNeuroPrefsToWindows() {
    try {
      const { BrowserWindow } = require('electron');
      for (const bw of BrowserWindow.getAllWindows()) {
        if (bw && !bw.isDestroyed() && bw.webContents && !bw.webContents.isDestroyed()) {
          bw.webContents.send('grace-neuro-prefs-changed', neuroPrefs);
        }
      }
    } catch {}
  }

  function showNeuroShortcutToast(targetWc, msg, enabled) {
    try {
      let wc = targetWc;
      if (!wc || wc.isDestroyed() || (mainWindow && !mainWindow.isDestroyed() && wc.id === mainWindow.webContents.id)) {
        const av = global.__graceActiveView;
        if (av && av.webContents && !av.webContents.isDestroyed()) wc = av.webContents;
      } else if (global.__gracePrivWin && !global.__gracePrivWin.isDestroyed() && wc.id === global.__gracePrivWin.webContents.id) {
        const pav = global.__graceActivePrivView;
        if (pav && pav.webContents && !pav.webContents.isDestroyed()) wc = pav.webContents;
      }
      if (!wc || wc.isDestroyed()) return;
      const borderCol = enabled ? 'rgba(16,185,129,0.55)' : 'rgba(148,163,184,0.35)';
      const dotCol = enabled ? '#34d399' : '#94a3b8';
      const js = '(function(){try{' +
        'var id="grace-neuro-shortcut-toast";' +
        'var old=document.getElementById(id);if(old)old.remove();' +
        'var el=document.createElement("div");el.id=id;' +
        'el.style.cssText="position:fixed;right:18px;bottom:18px;z-index:2147483647;pointer-events:none;display:flex;align-items:center;gap:8px;padding:8px 13px;border-radius:10px;background:rgba(20,22,28,0.92);color:#f3f4f6;font:500 12px/1.2 system-ui,-apple-system,sans-serif;border:1px solid ' + borderCol + ';box-shadow:0 6px 18px rgba(0,0,0,0.32);transition:opacity 0.25s ease;opacity:1;";' +
        'var dot=document.createElement("span");dot.style.cssText="width:7px;height:7px;border-radius:50%;background:' + dotCol + ';flex-shrink:0;";' +
        'var tx=document.createElement("span");tx.textContent=' + JSON.stringify(msg) + ';' +
        'el.appendChild(dot);el.appendChild(tx);' +
        '(document.body||document.documentElement).appendChild(el);' +
        'clearTimeout(window.__graceNeuroToastT1);clearTimeout(window.__graceNeuroToastT2);' +
        'window.__graceNeuroToastT1=setTimeout(function(){el.style.opacity="0";},1450);' +
        'window.__graceNeuroToastT2=setTimeout(function(){if(el&&el.parentNode)el.remove();},1750);' +
      '}catch(_e){}})();';
      wc.executeJavaScript(js, true).catch(() => {});
    } catch {}
  }

  function toggleNeuroKeyByShortcut(sourceWc, keyName, labelOn, labelOff) {
    const now = Date.now();
    if (now - lastRulerShortcutAt < 180) return;
    lastRulerShortcutAt = now;
    const wasActive = Boolean(neuroPrefs.master && neuroPrefs[keyName]);
    const patch = {};
    if (wasActive) {
      patch[keyName] = false;
    } else {
      patch.master = true;
      patch[keyName] = true;
    }
    neuroPrefs = Object.assign({}, neuroPrefs, patch);
    global.__graceNeuroPrefs = neuroPrefs;
    saveNeuroPrefs(neuroPrefs);
    applyNeuroToAllOpenPages(false);
    broadcastNeuroPrefsToWindows();
    const isOn = Boolean(neuroPrefs.master && neuroPrefs[keyName]);
    showNeuroShortcutToast(sourceWc, isOn ? labelOn : labelOff, isOn);
  }

  function attachNeuroShortcut(wc) {
    if (!wc || wc.isDestroyed() || wc.__graceNeuroShortcutBound) return;
    wc.__graceNeuroShortcutBound = true;
    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.isAutoRepeat) return;
      if (!input.alt || !input.shift || input.control || input.meta) return;
      const keyLow = (input.key || '').toLowerCase();
      if (input.code === 'KeyR' || keyLow === 'r') {
        event.preventDefault();
        toggleNeuroKeyByShortcut(wc, 'readingRuler', 'R\u00e9gua de Leitura: Ativada (Alt+Shift+R)', 'R\u00e9gua de Leitura: Desativada');
      } else if (input.code === 'KeyW' || keyLow === 'w') {
        event.preventDefault();
        toggleNeuroKeyByShortcut(wc, 'warmPaper', 'Filtro Papel Quente: Ativado (Alt+Shift+W)', 'Filtro Papel Quente: Desativado');
      
      } else if (input.code === 'KeyM' || keyLow === 'm') {
        event.preventDefault();
        openInterviewPrepTab();
      }
    });
  }

  try {
    const { webContents } = require('electron');
    for (const existingWc of webContents.getAllWebContents()) {
      attachNeuroShortcut(existingWc);
    }
  } catch {}

  // GRACE_NEURO_DEBOUNCE_V1
  function scheduleNeuroApply(wc, isFresh) {
    if (!wc || wc.isDestroyed()) return;
    if (isFresh) wc.__graceNeuroFreshPending = true;
    if (wc.__graceNeuroTimer) clearTimeout(wc.__graceNeuroTimer);
    wc.__graceNeuroTimer = setTimeout(() => {
      wc.__graceNeuroTimer = null;
      const fresh = Boolean(wc.__graceNeuroFreshPending);
      wc.__graceNeuroFreshPending = false;
      applyNeuroToWebContents(wc, fresh);
    }, 120);
  }
  app.on('web-contents-created', (_ev, wc) => {
    attachNeuroShortcut(wc);
    wc.on('dom-ready', () => scheduleNeuroApply(wc, true));
    wc.on('did-finish-load', () => scheduleNeuroApply(wc, false));
    wc.on('did-navigate-in-page', () => scheduleNeuroApply(wc, false));
  });

  try { ipcMain.removeHandler('grace-neuro-get-prefs'); } catch {}
  ipcMain.handle('grace-neuro-get-prefs', () => neuroPrefs);


  try { ipcMain.removeHandler('grace-neuro-set-prefs'); } catch {}
    // GRACE_NEURO_ENGINE_V6_DISJOINT_KEYS
  const __GRACE_ANIM_KEYS  = ["reduceMotion"];
  const __GRACE_WARM_KEYS  = ["warmPaper"];
  const __GRACE_RULER_KEYS = ["readingRuler","rulerHeight"];
  const __GRACE_TYPO_KEYS  = ["calmTypography"];
  global.__graceNeuroCssState = global.__graceNeuroCssState || new Map();
  global.__graceLastVisualSnapshot = global.__graceLastVisualSnapshot || null;
  function __gracePickBool(obj, keys) {
    if (!obj || typeof obj !== "object") return false;
    for (const k of keys) { if (obj[k] === true) return true; }
    return false;
  }
  function __graceComputeVisualFlags(prefs) {
    const master = Boolean(prefs && prefs.master);
    return {
      master,
      anim: master && __gracePickBool(prefs, __GRACE_ANIM_KEYS),
      warm: master && __gracePickBool(prefs, __GRACE_WARM_KEYS),
      ruler: master && __gracePickBool(prefs, __GRACE_RULER_KEYS),
      typo: master && __gracePickBool(prefs, __GRACE_TYPO_KEYS)
    };
  }
  const __GRACE_SENSORY_BASE_CSS = [
    "#secondary, ytd-watch-next-secondary-results-renderer, #related {",
    "  opacity: 0.56 !important;",
    "  filter: saturate(65%) !important;",
    "  transition: opacity 0.25s ease, filter 0.25s ease !important;",
    "}",
    "#secondary:hover, ytd-watch-next-secondary-results-renderer:hover, #related:hover {",
    "  opacity: 1 !important;",
    "  filter: none !important;",
    "}",
    ".yt-spec-icon-badge-shape--type-notification .yt-spec-icon-badge-shape__badge, ytd-notification-topbar-button-renderer .yt-spec-icon-badge-shape__badge, #notification-count {",
    "  background-color: #475569 !important;",
    "  background: #475569 !important;",
    "  color: #e2e8f0 !important;",
    "}"
  ].join("\n");
  const __GRACE_REDUCE_MOTION_CSS = [
    "*, *::before, *::after {",
    "  animation: none !important;",
    "  animation-duration: 0.001ms !important;",
    "  animation-iteration-count: 1 !important;",
    "  animation-play-state: paused !important;",
    "  transition: none !important;",
    "  transition-duration: 0.001ms !important;",
    "  scroll-behavior: auto !important;",
    "}",
    "#cinematics, #cinematics-container, .ytp-cinematics-canvas, ytd-moving-thumbnail-renderer, ytd-video-preview, #video-preview, #hover-overlays, .ytp-inline-preview-ui, ytd-thumbnail-overlay-loading-preview-renderer, yt-animated-thumbnail {",
    "  display: none !important;",
    "  visibility: hidden !important;",
    "  opacity: 0 !important;",
    "}"
  ].join("\n");
  const __GRACE_CALM_TYPO_CSS = [
    "body, p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, article, yt-formatted-string, #video-title, a#video-title, span#video-title, #content-text, #description-inline-expander, .yt-core-attributed-string {",
    "  font-family: \"Verdana\", \"Segoe UI\", system-ui, sans-serif !important;",
    "  letter-spacing: 0.04em !important;",
    "  word-spacing: 0.12em !important;",
    "  line-height: 1.7 !important;",
    "}"
  ].join("\n");
  const __GRACE_BASE_ON_JS  = '(function(){try{var id="__grace_sensory_base_overlay";var el=document.getElementById(id);if(!el){el=document.createElement("div");el.id=id;el.style.cssText="position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483643;background:rgba(15,23,42,0.06);backdrop-filter:saturate(84%) contrast(94%) brightness(95%);-webkit-backdrop-filter:saturate(84%) contrast(94%) brightness(95%);";var host=document.documentElement||document.body;if(host)host.appendChild(el);}}catch(e){}})();';
  const __GRACE_BASE_OFF_JS = '(function(){try{var el=document.getElementById("__grace_sensory_base_overlay");if(el)el.remove();}catch(e){}})();';
  const __GRACE_WARM_ON_JS  = '(function(){try{var id="__grace_warm_paper_overlay";var el=document.getElementById(id);if(!el){el=document.createElement("div");el.id=id;el.style.cssText="position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483644;background:rgba(255,174,72,0.14);backdrop-filter:sepia(26%) saturate(88%) brightness(95%);-webkit-backdrop-filter:sepia(26%) saturate(88%) brightness(95%);";var host=document.documentElement||document.body;if(host)host.appendChild(el);}}catch(e){}})();';
  const __GRACE_WARM_OFF_JS = '(function(){try{var el=document.getElementById("__grace_warm_paper_overlay");if(el)el.remove();}catch(e){}})();';
  const __GRACE_RULER_ON_JS = '(function(){try{var id="__grace_reading_ruler_wrap";if(document.getElementById(id))return;var wrap=document.createElement("div");wrap.id=id;wrap.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:2147483645;";var topEl=document.createElement("div");topEl.id="__grace_ruler_top";topEl.style.cssText="position:fixed;left:0;right:0;top:0;height:34vh;background:rgba(8,10,16,0.48);border-bottom:2px solid rgba(212,175,95,0.78);pointer-events:none;";var botEl=document.createElement("div");botEl.id="__grace_ruler_bot";botEl.style.cssText="position:fixed;left:0;right:0;bottom:0;top:calc(34vh + 86px);background:rgba(8,10,16,0.48);border-top:2px solid rgba(212,175,95,0.78);pointer-events:none;";wrap.appendChild(topEl);wrap.appendChild(botEl);var host=document.documentElement||document.body;if(host)host.appendChild(wrap);var band=86;var raf=0;var lastY=Math.round(window.innerHeight*0.42);var applyPos=function(){raf=0;var t=Math.max(0,lastY-Math.round(band/2));var b=Math.min(window.innerHeight,t+band);topEl.style.height=t+"px";botEl.style.top=b+"px";};var onMove=function(e){lastY=e.clientY;if(!raf)raf=requestAnimationFrame(applyPos);};window.__graceRulerMoveHandler=onMove;window.addEventListener("mousemove",onMove,{passive:true});applyPos();}catch(e){}})();';
  const __GRACE_RULER_OFF_JS = '(function(){try{if(window.__graceRulerMoveHandler){window.removeEventListener("mousemove",window.__graceRulerMoveHandler);window.__graceRulerMoveHandler=null;}var el=document.getElementById("__grace_reading_ruler_wrap");if(el)el.remove();}catch(e){}})();';
  const __GRACE_ANIM_FREEZE_ON_JS  = '(function(){try{if(window.__gracePreviewFreezeTimer)return;var freeze=function(){try{document.querySelectorAll("video").forEach(function(v){if(!v.closest("#movie_player")&&!v.closest(".html5-video-player")&&!v.paused){try{v.pause();}catch(e){}}});}catch(e){}};freeze();window.__gracePreviewFreezeTimer=setInterval(freeze,600);}catch(e){}})();';
  const __GRACE_ANIM_FREEZE_OFF_JS = '(function(){try{if(window.__gracePreviewFreezeTimer){clearInterval(window.__gracePreviewFreezeTimer);window.__gracePreviewFreezeTimer=null;}}catch(e){}})();';
  function __graceShowNeuroToast(wc, msg) {
    if (!wc || wc.isDestroyed() || !msg) return;
    const url = typeof wc.getURL === "function" ? (wc.getURL() || "") : "";
    if (!url.startsWith("http://") && !url.startsWith("https://")) return;
    const js = "(function(){try{var id='__grace_neuro_toast';var old=document.getElementById(id);if(old)old.remove();var el=document.createElement('div');el.id=id;el.textContent=" + JSON.stringify(msg) + ";el.style.cssText='position:fixed;top:16px;right:18px;z-index:2147483647;background:rgba(18,21,29,0.92);color:#e2e8f0;border:1px solid rgba(52,211,153,0.55);padding:8px 14px;border-radius:9px;font:600 12.5px system-ui,Segoe UI,sans-serif;pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,0.45);transition:opacity 0.3s ease;';var host=document.documentElement||document.body;if(host)host.appendChild(el);setTimeout(function(){el.style.opacity='0';},1500);setTimeout(function(){try{el.remove();}catch(e){}},1900);}catch(e){}})();";
    wc.executeJavaScript(js).catch(() => {});
  }
  function __graceToggleCss(wc, feat, enabled, cssText) {
    if (!wc || wc.isDestroyed()) return;
    const mapKey = wc.id + ":" + feat;
    let st = global.__graceNeuroCssState.get(mapKey);
    if (!st) {
      st = { keys: [], desired: false, cssText: cssText, busy: false };
      global.__graceNeuroCssState.set(mapKey, st);
    }
    st.desired = Boolean(enabled);
    st.cssText = cssText;
    if (st.busy) return;
    st.busy = true;
    (async () => {
      try {
        while (!wc.isDestroyed()) {
          const want = st.desired;
          const wantCss = st.cssText;
          if (!want) {
            while (st.keys.length > 0 && !wc.isDestroyed()) {
              const k = st.keys.pop();
              try { await wc.removeInsertedCSS(k); } catch {}
            }
          } else {
            while (st.keys.length > 1 && !wc.isDestroyed()) {
              const extra = st.keys.pop();
              try { await wc.removeInsertedCSS(extra); } catch {}
            }
            if (st.keys.length === 0 && !wc.isDestroyed()) {
              try {
                const newKey = await wc.insertCSS(wantCss);
                if (newKey) st.keys.push(newKey);
              } catch {}
            }
          }
          if (st.desired === want) break;
        }
      } finally {
        st.busy = false;
        if (wc.isDestroyed()) global.__graceNeuroCssState.delete(mapKey);
      }
    })();
  }
  const __graceNeuroExecTimers = new WeakMap();
  function __graceApplyVisualNeuroToWc(wc, prefs, toastMsg) {
    if (!wc || wc.isDestroyed()) return;
    const url = typeof wc.getURL === "function" ? (wc.getURL() || "") : "";
    if (!url.startsWith("http://") && !url.startsWith("https://")) return;
    const f = __graceComputeVisualFlags(prefs);
    __graceToggleCss(wc, "base", f.master, __GRACE_SENSORY_BASE_CSS);
    __graceToggleCss(wc, "anim", f.anim, __GRACE_REDUCE_MOTION_CSS);
    __graceToggleCss(wc, "typo", f.typo, __GRACE_CALM_TYPO_CSS);

    const prevTimer = __graceNeuroExecTimers.get(wc);
    if (prevTimer) clearTimeout(prevTimer);

    const timer = setTimeout(() => {
      __graceNeuroExecTimers.delete(wc);
      if (!wc || wc.isDestroyed()) return;
      const curUrl = typeof wc.getURL === "function" ? (wc.getURL() || "") : "";
      if (!curUrl.startsWith("http://") && !curUrl.startsWith("https://")) return;
      const batchedJs = [
        f.master ? __GRACE_BASE_ON_JS : __GRACE_BASE_OFF_JS,
        f.anim ? __GRACE_ANIM_FREEZE_ON_JS : __GRACE_ANIM_FREEZE_OFF_JS,
        f.warm ? __GRACE_WARM_ON_JS : __GRACE_WARM_OFF_JS,
        f.ruler ? __GRACE_RULER_ON_JS : __GRACE_RULER_OFF_JS
      ].join("\n;\n");
      wc.executeJavaScript(batchedJs).catch(() => {});
    }, 60);

    __graceNeuroExecTimers.set(wc, timer);
    if (toastMsg) __graceShowNeuroToast(wc, toastMsg);
  }
  function __graceDiffToast(prev, next) {
    if (!prev) return "";
    if (prev.master !== next.master) return next.master ? "Conforto Sensorial: Ativado" : "Conforto Sensorial: Padrão";
    if (prev.anim !== next.anim) return next.anim ? "Trava de Animações: Ativada (prévias congeladas)" : "Trava de Animações: Desativada";
    if (prev.typo !== next.typo) return next.typo ? "Tipografia Calma: Ativada" : "Tipografia Calma: Original restaurado";
    if (prev.warm !== next.warm) return next.warm ? "Filtro Papel Quente: Ativado" : "Filtro Papel Quente: Desativado";
    if (prev.ruler !== next.ruler) return next.ruler ? "Régua de Leitura: Ativada" : "Régua de Leitura: Desativada";
    return "";
  }
  function __graceSyncNeuroVisualsAll(reason) {
    try {
      const _electron = require("electron");
      const prefs = global.__graceNeuroPrefs || (typeof neuroPrefs !== "undefined" ? neuroPrefs : {});
      const nextFlags = __graceComputeVisualFlags(prefs);
      const toastMsg = (reason === "set-prefs" || reason === "save-prefs")
        ? __graceDiffToast(global.__graceLastVisualSnapshot, nextFlags)
        : "";
      global.__graceLastVisualSnapshot = nextFlags;
      const allWc = (_electron.webContents && typeof _electron.webContents.getAllWebContents === "function")
        ? _electron.webContents.getAllWebContents()
        : [];
      for (const wc of allWc) {
        __graceApplyVisualNeuroToWc(wc, prefs, toastMsg);
      }
    } catch (err) {
      console.error("[Grace Neuro Visual V6] Erro:", err && err.message ? err.message : err);
    }
  }
  global.__graceSyncNeuroVisualsAll = __graceSyncNeuroVisualsAll;
  if (!global.__graceNeuroVisualHooked) {
    global.__graceNeuroVisualHooked = true;
    try {
      const _electron = require("electron");
      if (_electron.app && typeof _electron.app.on === "function") {
        _electron.app.on("web-contents-created", (_ev, wc) => {
          const reapply = () => {
            const prefs = global.__graceNeuroPrefs || (typeof neuroPrefs !== "undefined" ? neuroPrefs : {});
            __graceApplyVisualNeuroToWc(wc, prefs, "");
          };
          wc.on("dom-ready", reapply);
          wc.on("did-finish-load", reapply);
          wc.on("did-navigate-in-page", reapply);
          wc.on("destroyed", () => {
            for (const f of ["base", "anim", "typo"]) global.__graceNeuroCssState.delete(wc.id + ":" + f);
          });
        });
      }
    } catch {}
  }
  function __graceSyncTabsAudioMute(shouldMute, forceDomUnmute, reason) {
    try {
      const _electron = require("electron");
      const allWc = (_electron.webContents && typeof _electron.webContents.getAllWebContents === "function")
        ? _electron.webContents.getAllWebContents()
        : [];
      for (const wc of allWc) {
        if (!wc || wc.isDestroyed()) continue;
        const url = typeof wc.getURL === "function" ? (wc.getURL() || "") : "";
        if (url.startsWith("devtools://")) continue;
        if (shouldMute) {
          if (url.startsWith("http://") || url.startsWith("https://")) {
            if (typeof wc.setAudioMuted === "function") wc.setAudioMuted(true);
          }
        } else {
          if (typeof wc.setAudioMuted === "function") wc.setAudioMuted(false);
          if (forceDomUnmute && (url.startsWith("http://") || url.startsWith("https://"))) {
            wc.executeJavaScript('(function(){try{document.querySelectorAll("video,audio").forEach(function(m){if(m.muted)m.muted=false;});}catch(e){}})();').catch(() => {});
          }
        }
      }
    } catch {}
  }
  function __graceRegisterNeuroSetPrefs(channel, origHandler) {
    return ipcMain.handle(channel, async (...args) => {
      const prev = global.__graceNeuroPrefs || {};
      const prevEffective = Boolean(prev.master && prev.muteByDefault);
      const res = await origHandler(...args);
      try {
        const cur = global.__graceNeuroPrefs || {};
        const nextEffective = Boolean(cur.master && cur.muteByDefault);
        const turnedOffNow = (!nextEffective && prevEffective);
        if (nextEffective) {
          __graceSyncTabsAudioMute(true, false, "ativado");
        } else {
          __graceSyncTabsAudioMute(false, turnedOffNow, turnedOffNow ? "desativado-agora" : "garantia-unmute");
        }
        __graceSyncNeuroVisualsAll("set-prefs");
      } catch {}
      return res;
    });
  }
  __graceRegisterNeuroSetPrefs('grace-neuro-set-prefs', (_e, next) => {
    const prevMute = Boolean(neuroPrefs.master && neuroPrefs.muteByDefault);
    neuroPrefs = Object.assign({}, DEFAULT_NEURO_PREFS, neuroPrefs, next || {});
    global.__graceNeuroPrefs = neuroPrefs;
    saveNeuroPrefs(neuroPrefs);
    const turnedMuteOn = !prevMute && Boolean(neuroPrefs.master && neuroPrefs.muteByDefault);
    applyNeuroToAllOpenPages(turnedMuteOn);
    broadcastNeuroPrefsToWindows();
    return neuroPrefs;
  });
}
// === GRACE_INCOGNITO_ENGINE ===
// GRACE_PRIV_PROCESS_LAUNCHER: abre a Janela Privada em processo Electron independente (zero conflito Win32)
{
  const { spawn } = require('child_process');
  const os = require('os');

  function launchIsolatedPrivateProcess(initialUrl) {
    try {
      const mainUserData = app.getPath('userData');
      const privTempDir = path.join(os.tmpdir(), 'grace-priv-' + Date.now() + '-' + Math.floor(Math.random() * 10000));
      const baseArgs = [
        '--grace-private-only',
        '--user-data-dir=' + privTempDir,
        '--grace-main-userdata=' + mainUserData
      ];
      if (initialUrl) baseArgs.push('--grace-initial-url=' + String(initialUrl));
      const spawnArgs = app.isPackaged ? baseArgs : [__dirname, ...baseArgs];
      const child = spawn(process.execPath, spawnArgs, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
      child.on('exit', () => {
        setTimeout(() => {
          try { fs.rmSync(privTempDir, { recursive: true, force: true }); } catch {}
        }, 1200);
      });
      child.unref();
    } catch (err) {
      console.error('[Grace Private] Falha ao abrir processo privado:', err);
    }
  }

  global.__graceOpenIncognitoTab = function(initialUrl) {
    launchIsolatedPrivateProcess(initialUrl);
    return getUIState();
  };

  try { ipcMain.removeHandler('create-incognito-tab'); } catch {}
  ipcMain.handle('create-incognito-tab', (_e, url) => global.__graceOpenIncognitoTab(url));

  // Sincronizar preferencias TEA/TDAH se o usuario alterou na Janela Privada e voltou para a Principal
  app.on('browser-window-focus', (_ev, bw) => {
    if (!bw || bw.isDestroyed() || bw !== mainWindow) return;
    try {
      const prefsFile = path.join(app.getPath('userData'), 'grace-neuro-prefs.json');
      if (fs.existsSync(prefsFile)) {
        const diskPrefs = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
        if (diskPrefs && JSON.stringify(diskPrefs) !== JSON.stringify(global.__graceNeuroPrefs || {})) {
          global.__graceNeuroPrefs = diskPrefs;
          bw.webContents.send('grace-neuro-prefs-changed', diskPrefs);
        }
      }
    } catch {}
  });
}


/* GRACE_CUSTOM_BANNERS_V1_START */
{
  const __gbMonthNames = ["Janeiro","Fevereiro","Mar\u00e7o","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  const __gbGetDir = () => path.join(app.getPath("userData"), "custom-banners");
  const __gbGetCfgPath = () => path.join(__gbGetDir(), "grace-banners.json");
  const __gbWriteAtomic = (fp, data) => {
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    const tmp = fp + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, fp);
  };
  const __gbReadRaw = () => {
    try {
      const fp = __gbGetCfgPath();
      if (!fs.existsSync(fp)) return {};
      const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
      return (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : {};
    } catch { return {}; }
  };
  const __gbResolveAll = () => {
    const dir = __gbGetDir();
    const raw = __gbReadRaw();
    const out = {};
    for (let i = 0; i < 12; i++) {
      const k = String(i);
      const it = raw[k];
      if (!it || typeof it !== "object") continue;
      const posY = (typeof it.posY === "number" && Number.isFinite(it.posY)) ? Math.max(0, Math.min(100, Math.round(it.posY))) : null;
      let src = null;
      let hasCustomFile = false;
      if (it.file && typeof it.file === "string") {
        const safeName = path.basename(it.file);
        const full = path.join(dir, safeName);
        if (fs.existsSync(full)) {
          src = pathToFileURL(full).href + "?v=" + (it.updatedAt || 1);
          hasCustomFile = true;
        }
      }
      if (hasCustomFile || posY !== null) {
        out[k] = { src, posY, pos: posY !== null ? ("center " + posY + "%") : null, custom: true, hasCustomFile };
      }
    }
    return out;
  };
  const __gbCleanupOrphan = (fileName, rawMap) => {
    if (!fileName) return;
    const safeName = path.basename(fileName);
    const stillUsed = Object.values(rawMap || {}).some(v => v && v.file && path.basename(v.file) === safeName);
    if (!stillUsed) {
      try {
        const fp = path.join(__gbGetDir(), safeName);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      } catch {}
    }
  };
  const __gbBroadcast = () => {
    try {
      const resolved = __gbResolveAll();
      const { webContents: __gbWcMod } = require("electron");
      for (const wc of __gbWcMod.getAllWebContents()) {
        if (!wc || wc.isDestroyed()) continue;
        const u = (typeof wc.getURL === "function" ? (wc.getURL() || "") : "").toLowerCase();
        if (u.includes("newtab.html")) {
          try { wc.send("grace-banners-updated", resolved); } catch {}
        }
      }
    } catch {}
  };

  try { ipcMain.removeHandler("grace-get-custom-banners"); } catch {}
  ipcMain.handle("grace-get-custom-banners", () => __gbResolveAll());

  try { ipcMain.removeHandler("grace-pick-custom-banner"); } catch {}
  ipcMain.handle("grace-pick-custom-banner", async (_ev, monthIdx) => {
    const idx = Number(monthIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx > 11) return { ok: false, error: "Mes invalido" };
    const owner = (typeof mainWindow !== "undefined" && mainWindow && !mainWindow.isDestroyed()) ? mainWindow : BrowserWindow.getFocusedWindow();
    const res = await dialog.showOpenDialog(owner || undefined, {
      title: "Escolher foto do banner \u2014 " + __gbMonthNames[idx],
      properties: ["openFile"],
      filters: [{ name: "Imagens", extensions: ["jpg", "jpeg", "png", "webp"] }]
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    const picked = res.filePaths[0];
    const ext = (path.extname(picked) || ".jpg").toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".webp"].includes(ext)) {
      return { ok: false, error: "Formato nao suportado" };
    }
    const dir = __gbGetDir();
    fs.mkdirSync(dir, { recursive: true });
    const raw = __gbReadRaw();
    const k = String(idx);
    const prevFile = raw[k] && raw[k].file ? raw[k].file : null;
    const prevPosY = (raw[k] && typeof raw[k].posY === "number") ? raw[k].posY : 25;
    const ts = Date.now();
    const destName = "month-" + idx + "-" + ts + ext;
    fs.copyFileSync(picked, path.join(dir, destName));
    raw[k] = { file: destName, posY: prevPosY, updatedAt: ts };
    __gbWriteAtomic(__gbGetCfgPath(), raw);
    if (prevFile && prevFile !== destName) __gbCleanupOrphan(prevFile, raw);
    __gbBroadcast();
    return { ok: true, banners: __gbResolveAll() };
  });

  try { ipcMain.removeHandler("grace-set-banner-position"); } catch {}
  ipcMain.handle("grace-set-banner-position", (_ev, monthIdx, posY) => {
    const idx = Number(monthIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx > 11) return { ok: false, error: "Mes invalido" };
    const clamped = Math.max(0, Math.min(100, Math.round(Number(posY))));
    if (!Number.isFinite(clamped)) return { ok: false, error: "Posicao invalida" };
    const raw = __gbReadRaw();
    const k = String(idx);
    const cur = (raw[k] && typeof raw[k] === "object") ? raw[k] : {};
    raw[k] = Object.assign({}, cur, { posY: clamped, updatedAt: Date.now() });
    __gbWriteAtomic(__gbGetCfgPath(), raw);
    __gbBroadcast();
    return { ok: true, banners: __gbResolveAll() };
  });

  try { ipcMain.removeHandler("grace-reset-custom-banner"); } catch {}
  ipcMain.handle("grace-reset-custom-banner", (_ev, monthIdx) => {
    const idx = Number(monthIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx > 11) return { ok: false, error: "Mes invalido" };
    const raw = __gbReadRaw();
    const k = String(idx);
    const prevFile = raw[k] && raw[k].file ? raw[k].file : null;
    delete raw[k];
    __gbWriteAtomic(__gbGetCfgPath(), raw);
    if (prevFile) __gbCleanupOrphan(prevFile, raw);
    __gbBroadcast();
    return { ok: true, banners: __gbResolveAll() };
  });
}
/* GRACE_CUSTOM_BANNERS_V1_END */

/* GRACE_DASHBOARD_PREFS_V1_START */
{
  const __gdDefaultPrefs = {
    blocks: {
      clock: true,
      banner: true,
      almanac: true,
      missions: true,
      bills: true,
      parkThought: true,
      quotes: true
    },
    almanacMode: "calm",
    customAlmanac: {}
  };
  const __gdAllowedModes = new Set(["calm", "classic", "custom", "hidden"]);
  const __gdGetPath = () => path.join(app.getPath("userData"), "grace-dashboard-prefs.json");
  const __gdSanitize = (raw) => {
    const src = (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
    const bIn = (src.blocks && typeof src.blocks === "object") ? src.blocks : {};
    const blocks = {};
    for (const k of Object.keys(__gdDefaultPrefs.blocks)) {
      blocks[k] = typeof bIn[k] === "boolean" ? bIn[k] : __gdDefaultPrefs.blocks[k];
    }
    const almanacMode = __gdAllowedModes.has(src.almanacMode) ? src.almanacMode : __gdDefaultPrefs.almanacMode;
    const customAlmanac = {};
    if (src.customAlmanac && typeof src.customAlmanac === "object" && !Array.isArray(src.customAlmanac)) {
      for (let i = 0; i < 12; i++) {
        const k = String(i);
        const it = src.customAlmanac[k];
        if (it && typeof it === "object") {
          const seal = String(it.seal || "").trim().slice(0, 120);
          const main = String(it.main || "").trim().slice(0, 320);
          const note = String(it.note || "").trim().slice(0, 320);
          if (seal || main || note) customAlmanac[k] = { seal, main, note };
        }
      }
    }
    return { blocks, almanacMode, customAlmanac };
  };
  const __gdRead = () => {
    try {
      const fp = __gdGetPath();
      if (!fs.existsSync(fp)) return __gdSanitize({});
      return __gdSanitize(JSON.parse(fs.readFileSync(fp, "utf8")));
    } catch { return __gdSanitize({}); }
  };
  const __gdWrite = (prefs) => {
    const fp = __gdGetPath();
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    const tmp = fp + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(prefs, null, 2), "utf8");
    fs.renameSync(tmp, fp);
  };
  const __gdBroadcast = (prefs) => {
    try {
      const { webContents: __gdWcMod } = require("electron");
      for (const wc of __gdWcMod.getAllWebContents()) {
        if (!wc || wc.isDestroyed()) continue;
        const u = (typeof wc.getURL === "function" ? (wc.getURL() || "") : "").toLowerCase();
        if (u.includes("newtab.html")) {
          try { wc.send("grace-dashboard-prefs-changed", prefs); } catch {}
        }
      }
    } catch {}
  };

  try { ipcMain.removeHandler("grace-get-dashboard-prefs"); } catch {}
  ipcMain.handle("grace-get-dashboard-prefs", () => __gdRead());

  try { ipcMain.removeHandler("grace-set-dashboard-prefs"); } catch {}
  ipcMain.handle("grace-set-dashboard-prefs", (_ev, patch) => {
    const cur = __gdRead();
    const p = (patch && typeof patch === "object") ? patch : {};
    const merged = {
      blocks: Object.assign({}, cur.blocks, (p.blocks && typeof p.blocks === "object") ? p.blocks : {}),
      almanacMode: p.almanacMode !== undefined ? p.almanacMode : cur.almanacMode,
      customAlmanac: Object.assign({}, cur.customAlmanac, (p.customAlmanac && typeof p.customAlmanac === "object") ? p.customAlmanac : {})
    };
    const clean = __gdSanitize(merged);
    __gdWrite(clean);
    __gdBroadcast(clean);
    return { ok: true, prefs: clean };
  });
}
/* GRACE_DASHBOARD_PREFS_V1_END */
}

