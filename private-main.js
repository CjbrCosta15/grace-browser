// Grace Browser - Processo Independente da Janela Privada (Zero conflito Win32/DWM)
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');

app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,MediaRouter,DialMediaRouteProvider');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
try { require('./src/pip/pip-engine'); } catch (_) {}

function getArgValue(prefix) {
  for (const arg of process.argv) {
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  }
  return '';
}

const MAIN_USER_DATA = getArgValue('--grace-main-userdata=') || app.getPath('userData');
const INITIAL_URL = getArgValue('--grace-initial-url=');
const INCOG_PARTITION = 'grace-incognito';
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const NEURO_PREFS_PATH = path.join(MAIN_USER_DATA, 'grace-neuro-prefs.json');

const DEFAULT_NEURO_PREFS = {
  master: true,
  reduceMotion: true,
  warmPaper: false,
  readingRuler: false,
  rulerHeight: 110,
  calmTypography: false,
  muteByDefault: false
};

let neuroPrefs = loadNeuroPrefs();
let privWin = null;
let lastShortcutAt = 0;

function loadNeuroPrefs() {
  try {
    if (fs.existsSync(NEURO_PREFS_PATH)) {
      return Object.assign({}, DEFAULT_NEURO_PREFS, JSON.parse(fs.readFileSync(NEURO_PREFS_PATH, 'utf8')) || {});
    }
  } catch {}
  return Object.assign({}, DEFAULT_NEURO_PREFS);
}

function saveNeuroPrefs(p) {
  /* GRACE_PRIV_DELEGATE_SAVE_V3 */
  return;
  try {
    const dir = path.dirname(NEURO_PREFS_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(NEURO_PREFS_PATH, JSON.stringify(p, null, 2), 'utf8');
  } catch {}
}

function normalizeBookmarkItem(item) {
  if (!item || typeof item !== 'object') return null;
  const url = String(item.url || item.href || item.link || '').trim();
  const low = url.toLowerCase();
  if (!low.startsWith('http://') && !low.startsWith('https://')) return null;
  const title = String(item.title || item.name || item.label || url).trim();
  const favicon = String(item.favicon || item.icon || item.favIconUrl || '').trim();
  return { title, url, favicon };
}

function extractBookmarksFromObj(obj, allowRootArray, depth) {
  if (!obj || typeof obj !== 'object' || depth > 3) return [];
  const out = [];
  const seen = new Set();
  function pushList(arr) {
    if (!Array.isArray(arr)) return;
    for (const entry of arr) {
      if (entry && Array.isArray(entry.children)) pushList(entry.children);
      const norm = normalizeBookmarkItem(entry);
      if (norm && !seen.has(norm.url)) { seen.add(norm.url); out.push(norm); }
    }
  }
  if (Array.isArray(obj)) { if (allowRootArray) pushList(obj); return out; }
  for (const key of Object.keys(obj)) {
    const kLow = key.toLowerCase();
    if (kLow.includes('bookmark') || kLow.includes('favorit')) {
      const val = obj[key];
      if (Array.isArray(val)) pushList(val);
      else if (val && typeof val === 'object') {
        for (const n of extractBookmarksFromObj(val, true, depth + 1)) {
          if (!seen.has(n.url)) { seen.add(n.url); out.push(n); }
        }
      }
    }
  }
  return out;
}

function readSharedBookmarks() {
  const candidates = ['grace-bookmarks.json', 'grace-state.json'];
  for (const file of candidates) {
    const full = path.join(MAIN_USER_DATA, file);
    try {
      if (!fs.existsSync(full)) continue;
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
      const list = extractBookmarksFromObj(parsed, file.includes('bookmark'), 0);
      if (list.length > 0) return list;
    } catch {}
  }
  return [];
}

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

function applyNeuroToWebContents(wc, isFresh) {
  try {
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return;
    const u = (wc.getURL() || '').toLowerCase();
    if (!u.startsWith('http://') && !u.startsWith('https://')) return;
    wc.executeJavaScript(buildPageComfortScript(neuroPrefs), true).catch(() => {});
    if (isFresh && neuroPrefs.master && neuroPrefs.muteByDefault) wc.setAudioMuted(true);
  } catch {}
}

function applyNeuroAll(muteNow) {
  /* GRACE_PRIV_DELEGATE_APPLY_ALL_V3 */
  if (typeof global.__privSyncAllWebviewsV3 === "function") return global.__privSyncAllWebviewsV3(false);
  const { webContents } = require('electron');
  for (const wc of webContents.getAllWebContents()) {
    applyNeuroToWebContents(wc, false);
    try {
      if (muteNow && wc && !wc.isDestroyed() && wc.getType() === 'webview') {
        const u = (wc.getURL() || '').toLowerCase();
        if ((u.startsWith('http://') || u.startsWith('https://')) && neuroPrefs.master && neuroPrefs.muteByDefault) {
          wc.setAudioMuted(true);
        }
      }
    } catch {}
  }
}

function showShortcutToast(wc, msg, enabled) {
  try {
    if (!wc || wc.isDestroyed()) return;
    const borderCol = enabled ? 'rgba(16,185,129,0.55)' : 'rgba(148,163,184,0.35)';
    const dotCol = enabled ? '#34d399' : '#94a3b8';
    const js = '(function(){try{' +
      'var id="grace-neuro-shortcut-toast";var old=document.getElementById(id);if(old)old.remove();' +
      'var el=document.createElement("div");el.id=id;' +
      'el.style.cssText="position:fixed;right:18px;bottom:18px;z-index:2147483647;pointer-events:none;display:flex;align-items:center;gap:8px;padding:8px 13px;border-radius:10px;background:rgba(20,22,28,0.92);color:#f3f4f6;font:500 12px/1.2 system-ui,-apple-system,sans-serif;border:1px solid ' + borderCol + ';box-shadow:0 6px 18px rgba(0,0,0,0.32);transition:opacity 0.25s ease;opacity:1;";' +
      'var dot=document.createElement("span");dot.style.cssText="width:7px;height:7px;border-radius:50%;background:' + dotCol + ';flex-shrink:0;";' +
      'var tx=document.createElement("span");tx.textContent=' + JSON.stringify(msg) + ';' +
      'el.appendChild(dot);el.appendChild(tx);(document.body||document.documentElement).appendChild(el);' +
      'clearTimeout(window.__graceNeuroToastT1);clearTimeout(window.__graceNeuroToastT2);' +
      'window.__graceNeuroToastT1=setTimeout(function(){el.style.opacity="0";},1450);' +
      'window.__graceNeuroToastT2=setTimeout(function(){if(el&&el.parentNode)el.remove();},1750);' +
    '}catch(_e){}})();';
    wc.executeJavaScript(js, true).catch(() => {});
  } catch {}
}

function toggleKey(wc, keyName, msgOn, msgOff) {
  /* GRACE_PRIV_DELEGATE_TOGGLE_V3 */
  if (typeof global.__privToggleKeyV3 === "function") return global.__privToggleKeyV3(arguments[0], arguments[1], arguments[2], arguments[3]);
  const now = Date.now();
  if (now - lastShortcutAt < 180) return;
  lastShortcutAt = now;
  const wasOn = Boolean(neuroPrefs.master && neuroPrefs[keyName]);
  const patch = wasOn ? { [keyName]: false } : { master: true, [keyName]: true };
  neuroPrefs = Object.assign({}, neuroPrefs, patch);
  saveNeuroPrefs(neuroPrefs);
  applyNeuroAll(false);
  if (privWin && !privWin.isDestroyed()) privWin.webContents.send('grace-neuro-prefs-changed', neuroPrefs);
  const isOn = Boolean(neuroPrefs.master && neuroPrefs[keyName]);
  showShortcutToast(wc, isOn ? msgOn : msgOff, isOn);
}

function bindShortcuts(wc) {
  if (!wc || wc.isDestroyed() || wc.__privShortcutBound) return;
  wc.__privShortcutBound = true;
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    if (!input.alt || !input.shift || input.control || input.meta) return;
    const low = (input.key || '').toLowerCase();
    if (input.code === 'KeyR' || low === 'r') {
      event.preventDefault();
      toggleKey(wc, 'readingRuler', 'R\u00e9gua de Leitura: Ativada (Alt+Shift+R)', 'R\u00e9gua de Leitura: Desativada');
    } else if (input.code === 'KeyW' || low === 'w') {
      event.preventDefault();
      toggleKey(wc, 'warmPaper', 'Filtro Papel Quente: Ativado (Alt+Shift+W)', 'Filtro Papel Quente: Desativado');
    }
  });
}

app.on('web-contents-created', (_ev, wc) => {
  bindShortcuts(wc);
  if (wc.getType && wc.getType() === 'webview') {
    wc.setUserAgent(CHROME_UA);
    if (!wc.__gracePrivCtxBound) {
      wc.__gracePrivCtxBound = true;
      wc.on('context-menu', async (_event, params) => {
        const { Menu } = require('electron');
        const template = [];
        let hasVideo = params.mediaType === 'video';
        if (!hasVideo) {
          try {
            hasVideo = await wc.executeJavaScript(
              '(function(){var els=document.elementsFromPoint(' + Math.round(params.x) + ',' + Math.round(params.y) + ');return els.some(function(el){return el.tagName==="VIDEO"||Boolean(el.closest&&el.closest("#movie_player,.html5-video-player"));});})()',
              true
            );
          } catch {}
        }
        if (hasVideo) {
          template.push({
            label: '\uD83D\uDCFA Picture-in-picture',
            click: async () => {
              const ctrl = global.__gracePipCtrl;
              if (!ctrl || wc.isDestroyed()) return;
              if (typeof ctrl.isPipOpenFor === 'function' && ctrl.isPipOpenFor(wc)) {
                ctrl.closePip(false);
              } else if (typeof ctrl.openPipForView === 'function') {
                await ctrl.openPipForView({ webContents: wc });
              }
            }
          });
          template.push({
            label: '\uD83D\uDD01 Repetir',
            type: 'checkbox',
            checked: false,
            click: async () => {
              try { await wc.executeJavaScript('(function(){var v=document.querySelector("video");if(v)v.loop=!v.loop;})()', true); } catch {}
            }
          });
          template.push({
            label: '\uD83C\uDF9B\uFE0F Mostrar todos os controles',
            click: async () => {
              try { await wc.executeJavaScript('(function(){document.querySelectorAll("video").forEach(function(v){v.controls=true;});})()', true); } catch {}
            }
          });
          template.push({ type: 'separator' });
        }
        if (params.linkURL) {
          template.push({
            label: 'Abrir link em nova guia privada',
            click: () => { if (privWin && !privWin.isDestroyed()) privWin.webContents.send('priv-open-tab-url', params.linkURL); }
          });
          template.push({
            label: 'Copiar endere\u00e7o do link',
            click: () => { require('electron').clipboard.writeText(params.linkURL); }
          });
          template.push({ type: 'separator' });
        }
        if (params.selectionText) {
          template.push({ role: 'copy', label: 'Copiar' });
          template.push({ type: 'separator' });
        }
        if (params.isEditable) {
          template.push({ role: 'cut', label: 'Recortar' });
          template.push({ role: 'copy', label: 'Copiar' });
          template.push({ role: 'paste', label: 'Colar' });
          template.push({ type: 'separator' });
        }
        template.push({ label: 'Voltar', enabled: wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack(), click: () => wc.goBack() });
        template.push({ label: 'Avan\u00e7ar', enabled: wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward(), click: () => wc.goForward() });
        template.push({ label: 'Recarregar', click: () => wc.reload() });
        template.push({ type: 'separator' });
        template.push({ label: 'Inspecionar elemento', click: () => wc.inspectElement(params.x, params.y) });
        const menu = Menu.buildFromTemplate(template);
        if (privWin && !privWin.isDestroyed()) menu.popup({ window: privWin });
      });
    }
    if (!wc.__gracePrivOAuthBound) {
      wc.__gracePrivOAuthBound = true;
      wc.setWindowOpenHandler(({ url, frameName, disposition, features }) => {
        const lowerUrl = String(url || '').toLowerCase();
        if (frameName === 'GracePiPWindow' || lowerUrl.includes('#grace-pip')) {
          return { action: 'deny' };
        }
        if (disposition === 'other' && (lowerUrl === '' || lowerUrl === 'about:blank')) {
          return { action: 'allow' };
        }
        const isOAuthUrl =
          lowerUrl.includes('accounts.google.com') ||
          lowerUrl.includes('login.microsoftonline.com') ||
          lowerUrl.includes('login.live.com') ||
          lowerUrl.includes('github.com/login') ||
          lowerUrl.includes('appleid.apple.com') ||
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
        if (isOAuthUrl || hasPopupFeatures || isPopupDisposition) {
          return {
            action: 'allow',
            overrideBrowserWindowOptions: {
              width: 520,
              height: 660,
              center: true,
              autoHideMenuBar: true,
              title: 'Fazer Login (Privado) - Grace Browser',
              webPreferences: {
                partition: 'grace-incognito',
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: true,
                webSecurity: true
              }
            }
          };
        }
        if (url && (url.startsWith('http://') || url.startsWith('https://')) && privWin && !privWin.isDestroyed()) {
          privWin.webContents.send('priv-open-tab-url', url);
        }
        return { action: 'deny' };
      });
    }
    wc.setWindowOpenHandler(({ url }) => {
      if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
        if (privWin && !privWin.isDestroyed()) privWin.webContents.send('priv-open-tab-url', url);
      }
      return { action: 'deny' };
    });
    const schedule = (fresh) => {
      if (fresh) wc.__freshPending = true;
      if (wc.__neuroT) clearTimeout(wc.__neuroT);
      wc.__neuroT = setTimeout(() => {
        wc.__neuroT = null;
        const f = Boolean(wc.__freshPending);
        wc.__freshPending = false;
        applyNeuroToWebContents(wc, f);
      }, 120);
    };
    wc.on('dom-ready', () => schedule(true));
    wc.on('did-finish-load', () => schedule(false));
    wc.on('did-navigate-in-page', () => schedule(false));
  }
});

ipcMain.handle('priv-get-config', () => ({
  homeUrl: 'file://' + path.join(__dirname, 'renderer', 'incognito.html').split(path.sep).join('/'),
  partition: INCOG_PARTITION,
  initialUrl: INITIAL_URL || '',
  bookmarks: readSharedBookmarks()
}));

ipcMain.handle('priv-close-window', () => {
  if (privWin && !privWin.isDestroyed()) privWin.close();
  return true;
});

ipcMain.handle('grace-neuro-get-prefs', () => {
  neuroPrefs = loadNeuroPrefs();
  return neuroPrefs;
});

ipcMain.handle('grace-neuro-set-prefs', (_e, next) => {
  const prevMute = Boolean(neuroPrefs.master && neuroPrefs.muteByDefault);
  neuroPrefs = Object.assign({}, DEFAULT_NEURO_PREFS, neuroPrefs, next || {});
  saveNeuroPrefs(neuroPrefs);
  const turnedMuteOn = !prevMute && Boolean(neuroPrefs.master && neuroPrefs.muteByDefault);
  applyNeuroAll(turnedMuteOn);
  return neuroPrefs;
});

// GRACE_PRIV_OMNIBOX_SUGGEST
function fetchPrivateWebSuggestions(query) {
  return new Promise((resolve) => {
    const q = String(query || '').trim();
    if (!q || q.length < 1) return resolve([]);
    const reqUrl = 'https://duckduckgo.com/ac/?q=' + encodeURIComponent(q) + '&type=list';
    const req = https.get(reqUrl, { timeout: 1800, headers: { 'User-Agent': CHROME_UA } }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { data += chunk; if (data.length > 65536) req.destroy(); });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (Array.isArray(parsed) && Array.isArray(parsed[1])) {
            return resolve(parsed[1].filter(x => typeof x === 'string').slice(0, 6));
          }
        } catch {}
        resolve([]);
      });
    });
    req.on('timeout', () => { req.destroy(); resolve([]); });
    req.on('error', () => resolve([]));
  });
}

ipcMain.handle('priv-omnibox-suggest', async (_e, rawQuery) => {
  const q = String(rawQuery || '').trim();
  if (!q) return [];
  const qLow = q.toLowerCase();
  const items = [];
  const seen = new Set();

  // 1. Acao principal: abrir URL direta ou pesquisar privado
  const looksUrl = qLow.startsWith('http://') || qLow.startsWith('https://') || (q.includes('.') && !q.includes(' '));
  items.push({
    type: looksUrl ? 'url' : 'search',
    label: q,
    sub: looksUrl ? 'Abrir endere\u00e7o na Guia Privada' : 'Pesquisar de forma privada (DuckDuckGo)',
    value: q
  });
  seen.add(qLow);

  // 2. Favoritos correspondentes (somente leitura)
  try {
    const bms = readSharedBookmarks();
    let bmCount = 0;
    for (const bm of bms) {
      if (bmCount >= 2) break;
      const tLow = (bm.title || '').toLowerCase();
      const uLow = (bm.url || '').toLowerCase();
      if (tLow.includes(qLow) || uLow.includes(qLow)) {
        if (!seen.has(uLow)) {
          seen.add(uLow);
          items.push({ type: 'bookmark', label: bm.title || bm.url, sub: bm.url, value: bm.url });
          bmCount++;
        }
      }
    }
  } catch {}

  // 3. Sugestoes da web via DuckDuckGo (sem cookies/historico)
  if (!qLow.startsWith('http://') && !qLow.startsWith('https://')) {
    const webList = await fetchPrivateWebSuggestions(q);
    for (const term of webList) {
      const tLow = term.toLowerCase();
      if (!seen.has(tLow)) {
        seen.add(tLow);
        items.push({ type: 'suggest', label: term, sub: '', value: term });
      }
    }
  }
  return items.slice(0, 8);
});

app.whenReady().then(() => {
  const incogSes = session.fromPartition(INCOG_PARTITION);
  incogSes.setUserAgent(CHROME_UA);

  // === GRACE_CUSTOM_PIP_PRIV_V1 ===
  try {
    const pipTabPreload = path.join(__dirname, 'preload.js');
    const prevPreloads = incogSes.getPreloads ? incogSes.getPreloads() : [];
    if (!prevPreloads.includes(pipTabPreload) && incogSes.setPreloads) {
      incogSes.setPreloads([...prevPreloads, pipTabPreload]);
    }
    /* GRACE_PRIVATE_AUDIO_BOOST_V3 */
    let privAudioBoostLevel = 0;
    const PRIV_AUDIO_GAINS = [1.0, 1.5, 2.0, 2.5];
    function getPrivAudioBoostScript(gainValue) {
      return `(function(){
        var GAIN = ${gainValue};
        window.__graceAudioBoostLevel = GAIN;
        function applyGainToMedia(el) {
          if (!el) return;
          if (el._graceGainNode) {
            el._graceGainNode.gain.value = GAIN;
            if (window.__graceAudioCtx && window.__graceAudioCtx.state === 'suspended') {
              window.__graceAudioCtx.resume().catch(function(){});
            }
            el.dataset.graceBoosted = GAIN > 1 ? '1' : '0';
            return;
          }
          if (GAIN <= 1.0) {
            el.dataset.graceBoosted = '0';
            return;
          }
          try {
            el.volume = 1.0;
            el.muted = false;
            var AudioCtx = window.AudioContext || window.webkitAudioContext;
            var ctx = window.__graceAudioCtx || (window.__graceAudioCtx = new AudioCtx());
            if (ctx.state === 'suspended') ctx.resume().catch(function(){});
            var src = ctx.createMediaElementSource(el);
            var gain = ctx.createGain();
            gain.gain.value = GAIN;
            gain.channelCount = 2;
            src.connect(gain);
            gain.connect(ctx.destination);
            el._graceGainNode = gain;
            el.dataset.graceBoosted = '1';
          } catch (e) {
            try { el.volume = Math.min(GAIN, 1.0); } catch (_) {}
          }
        }
        document.querySelectorAll('video,audio').forEach(applyGainToMedia);
        if (!window.__graceAudioObserverInstalled) {
          window.__graceAudioObserverInstalled = true;
          var obs = new MutationObserver(function() {
            var g = window.__graceAudioBoostLevel || 1.0;
            if (g > 1.0) {
              document.querySelectorAll('video,audio').forEach(applyGainToMedia);
            }
          });
          if (document.documentElement) {
            obs.observe(document.documentElement, { childList: true, subtree: true });
          }
        }
      })()`;
    }
    function applyPrivAudioBoostToAll() {
      const gain = PRIV_AUDIO_GAINS[privAudioBoostLevel];
      const payload = { level: privAudioBoostLevel, gain };
      const script = getPrivAudioBoostScript(gain);
      for (const wc of webContents.getAllWebContents()) {
        if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
        try { wc.executeJavaScript(script, true).catch(() => {}); } catch {}
      }
      if (privWin && !privWin.isDestroyed() && privWin.webContents && !privWin.webContents.isDestroyed()) {
        try { privWin.webContents.send('priv-audio-boost-changed', payload); } catch {}
      }
      return payload;
    }
    try { ipcMain.removeHandler('priv-cycle-audio-boost'); } catch {}
    ipcMain.handle('priv-cycle-audio-boost', () => {
      privAudioBoostLevel = (privAudioBoostLevel + 1) % 4;
      return applyPrivAudioBoostToAll();
    });
    try { ipcMain.removeHandler('priv-get-audio-boost'); } catch {}
    ipcMain.handle('priv-get-audio-boost', () => ({
      level: privAudioBoostLevel,
      gain: PRIV_AUDIO_GAINS[privAudioBoostLevel]
    }));
    app.on('web-contents-created', (_ev, createdWc) => {
      if (createdWc && createdWc.getType && createdWc.getType() === 'webview') {
        createdWc.on('did-finish-load', () => {
          if (privAudioBoostLevel > 0) applyPrivAudioBoostToAll();
        });
        createdWc.on('before-input-event', (_e, input) => {
          if (input.type === 'keyDown' && input.alt && !input.control && !input.shift && (input.key === 'b' || input.key === 'B')) {
            privAudioBoostLevel = (privAudioBoostLevel + 1) % 4;
            applyPrivAudioBoostToAll();
          }
        });
      }
    });

    /* GRACE_VIDEO_STAGE_STABILIZER_V1 */
function __privApplyVideoStageStabilizer(wc) {
  if (!wc || wc.isDestroyed()) return;
  const url = typeof wc.getURL === 'function' ? (wc.getURL() || '') : '';
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;
  wc.executeJavaScript("\n(function __graceInstallVideoStageStabilizer() {\n  if (window.__graceVideoStageStabilizerInstalled) {\n    if (typeof window.__graceReflowVideoStage === 'function') window.__graceReflowVideoStage();\n    return;\n  }\n  window.__graceVideoStageStabilizerInstalled = true;\n\n  const isYouTube = /(^|\\.)youtube\\.com$/i.test(location.hostname);\n\n  // Evita flash branco do skeleton inicial no YouTube quando em tema escuro\n  if (isYouTube && !document.getElementById('__grace-yt-stage-style')) {\n    const st = document.createElement('style');\n    st.id = '__grace-yt-stage-style';\n    st.textContent = [\n      'html[dark], html[dark] body, html[dark] ytd-app { background-color: #0f0f0f !important; }',\n      'ytd-watch-flexy:not([is-two-columns_]) #player-theater-container, ytd-watch-flexy #player-container-inner { min-width: 0; }'\n    ].join('\\n');\n    (document.head || document.documentElement).appendChild(st);\n  }\n\n  function reflowStage() {\n    try {\n      if (document.hidden) return;\n      const vw = window.innerWidth || document.documentElement.clientWidth || 0;\n      if (vw < 760) return;\n\n      const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');\n      if (!player) return;\n\n      // Ignora intencionalmente o miniplayer oficial recolhido no canto inferior do YouTube\n      if (player.classList.contains('ytp-miniplayer') || player.closest('ytd-miniplayer[active]')) return;\n\n      const pRect = player.getBoundingClientRect();\n      const video = player.querySelector('video.html5-main-video, video');\n      const vRect = video ? video.getBoundingClientRect() : null;\n\n      const playerTooNarrow = isYouTube && location.pathname === '/watch' && pRect.width > 0 && pRect.width < 560;\n      const videoShrunkInsidePlayer = Boolean(\n        vRect && pRect.width >= 480 && vRect.width > 0 && vRect.width < (pRect.width * 0.78)\n      );\n\n      if (playerTooNarrow || videoShrunkInsidePlayer) {\n        if (typeof player.setSize === 'function') {\n          try { player.setSize(); } catch {}\n        }\n        if (typeof player.setInternalSize === 'function') {\n          try { player.setInternalSize(); } catch {}\n        }\n        window.dispatchEvent(new Event('resize'));\n      }\n    } catch {}\n  }\n\n  window.__graceReflowVideoStage = reflowStage;\n\n  // Dispara checagens escalonadas durante a hidratacao do skeleton -> player completo\n  [120, 420, 950, 1800, 3000].forEach((ms) => setTimeout(reflowStage, ms));\n\n  // Observa mudancas de tamanho do palco ou entrada tardia do elemento <video>\n  const ro = new ResizeObserver(() => reflowStage());\n  const attachObserver = () => {\n    const target = document.getElementById('movie_player') || document.querySelector('ytd-watch-flexy') || document.body;\n    if (target) {\n      try { ro.observe(target); } catch {}\n    }\n  };\n  attachObserver();\n\n  const mo = new MutationObserver(() => {\n    attachObserver();\n    reflowStage();\n  });\n  if (document.documentElement) {\n    mo.observe(document.documentElement, { childList: true, subtree: true });\n  }\n})();\n", true).catch(() => {});
}
app.on('web-contents-created', (_ev, createdWc) => {
  if (!createdWc || createdWc.isDestroyed()) return;
  const t = typeof createdWc.getType === 'function' ? createdWc.getType() : '';
  if (t !== 'window' && t !== 'webview' && t !== 'browserView') return;
  const run = () => __privApplyVideoStageStabilizer(createdWc);
  createdWc.on('dom-ready', run);
  createdWc.on('did-finish-load', run);
  createdWc.on('did-navigate-in-page', run);
});

    /* GRACE_PRIVATE_AUTO_PIP_V2 */
    const { webContents } = require('electron');
    const { registerPipIpc } = require('./src/pip/pip-main');
    let lastActivePrivWcId = null;

    function notifyPrivPipState() {
      const ctrl = global.__gracePipCtrl;
      const payload = {
        open: !!(ctrl && typeof ctrl.isPipOpenFor === 'function' && ctrl.isPipOpenFor()),
        sourceWcId: ctrl && typeof ctrl.getSourceWebContentsId === 'function' ? ctrl.getSourceWebContentsId() : null
      };
      if (privWin && !privWin.isDestroyed() && privWin.webContents && !privWin.webContents.isDestroyed()) {
        try { privWin.webContents.send('priv-pip-state-changed', payload); } catch {}
      }
      return payload;
    }

    function syncPrivateTabThrottling(activeWcId) {
      if (typeof activeWcId === 'number' && !Number.isNaN(activeWcId)) {
        lastActivePrivWcId = activeWcId;
      }
      const ctrl = global.__gracePipCtrl;
      const pipActive = Boolean(ctrl && typeof ctrl.isPipOpenFor === 'function' && ctrl.isPipOpenFor());
      for (const wc of webContents.getAllWebContents()) {
        if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
        const isPipSource = Boolean(pipActive && ctrl.isPipOpenFor(wc));
        const isActive = Boolean(lastActivePrivWcId && wc.id === lastActivePrivWcId);
        let isAudible = false;
        try { isAudible = wc.isCurrentlyAudible(); } catch {}
        const keepFast = isActive || isPipSource || isAudible;
        try {
          wc.setBackgroundThrottling(!keepFast);
          if (typeof wc.setFrameRate === 'function') {
            wc.setFrameRate(keepFast ? 60 : (pipActive ? 15 : 30));
          }
        } catch {}
      }
    }

    global.__graceOnPipOpened = function () {
      syncPrivateTabThrottling();
      notifyPrivPipState();
    };

    global.__graceOnPipClosed = function () {
      syncPrivateTabThrottling();
      notifyPrivPipState();
    };

    global.__gracePipCtrl = registerPipIpc(
      () => privWin,
      () => {
        if (privWin && !privWin.isDestroyed()) {
          if (privWin.isMinimized()) privWin.restore();
          privWin.show();
          privWin.focus();
          privWin.webContents.send('priv-pip-return-tab');
        }
        syncPrivateTabThrottling();
        notifyPrivPipState();
      },
      (wc) => (wc && !wc.isDestroyed() ? { webContents: wc } : null)
    );

    try { ipcMain.removeHandler('priv-sync-throttling'); } catch {}
    ipcMain.handle('priv-sync-throttling', (_e, activeWcId) => {
      syncPrivateTabThrottling(Number(activeWcId));
      return notifyPrivPipState();
    });

    try { ipcMain.removeHandler('priv-pip-status'); } catch {}
    ipcMain.handle('priv-pip-status', () => notifyPrivPipState());

    try { ipcMain.removeHandler('priv-pip-close'); } catch {}
    ipcMain.handle('priv-pip-close', () => {
      const ctrl = global.__gracePipCtrl;
      if (ctrl && typeof ctrl.closePip === 'function') ctrl.closePip(false);
      syncPrivateTabThrottling();
      notifyPrivPipState();
      return true;
    });

    try { ipcMain.removeHandler('priv-pip-toggle-wc'); } catch {}
    ipcMain.handle('priv-pip-toggle-wc', async (_e, wcId) => {
      const wc = webContents.fromId(Number(wcId));
      if (!wc || wc.isDestroyed()) return false;
      const ctrl = global.__gracePipCtrl;
      if (ctrl && typeof ctrl.isPipOpenFor === 'function' && ctrl.isPipOpenFor(wc)) {
        ctrl.closePip(false);
        syncPrivateTabThrottling();
        notifyPrivPipState();
        return true;
      }
      if (ctrl && typeof ctrl.openPipForView === 'function') {
        await ctrl.openPipForView({ webContents: wc });
      }
      syncPrivateTabThrottling();
      notifyPrivPipState();
      return true;
    });
  } catch (err) {
    console.error('[Grace Private PiP] Falha ao registrar PiP:', err);
  }

  privWin = new BrowserWindow({
    width: 1260,
    height: 840,
    center: true,
    show: false,
    title: 'Grace Browser \u2014 Janela Privada',
    autoHideMenuBar: true,
    backgroundColor: '#0d0a14',
    webPreferences: {
      preload: path.join(__dirname, 'renderer', 'incognito-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      backgroundThrottling: false
    }
  });

  privWin.loadURL('file://' + path.join(__dirname, 'renderer', 'incognito-window.html').split(path.sep).join('/'));

  privWin.once('ready-to-show', () => {
    if (!privWin || privWin.isDestroyed()) return;
    privWin.show();
    privWin.focus();
  });

  privWin.on('focus', () => { try { __privSyncAllWebviews(false); } catch {} });

// GRACE_PRIVATE_ISOLATED_NEURO_V3
let privNeuroPrefs = Object.assign({}, DEFAULT_NEURO_PREFS, {
  master: true,
  reduceMotion: false,
  warmPaper: false,
  readingRuler: false,
  rulerHeight: 110,
  calmTypography: false,
  muteByDefault: false
});
const __privCssState = new Map();

function __privLog(tag, payload) {
  try {
    const _fs = require("fs");
    const _os = require("os");
    const _path = require("path");
    const lp = _path.join(_os.tmpdir(), "grace-private-neuro.log");
    _fs.appendFileSync(lp, "[" + new Date().toISOString() + "] " + tag + " " + JSON.stringify(payload || {}) + "\n", "utf8");
  } catch {}
}

const __PRIV_BASE_CSS = [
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

const __PRIV_REDUCE_MOTION_CSS = [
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

const __PRIV_CALM_TYPO_CSS = [
  "body, p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, article, yt-formatted-string, #video-title, a#video-title, span#video-title, #content-text, #description-inline-expander, .yt-core-attributed-string {",
  "  font-family: \"Verdana\", \"Segoe UI\", system-ui, sans-serif !important;",
  "  letter-spacing: 0.04em !important;",
  "  word-spacing: 0.12em !important;",
  "  line-height: 1.7 !important;",
  "}"
].join("\n");

function __privToggleCssV3(wc, feat, enabled, cssText) {
  if (!wc || wc.isDestroyed()) return;
  const mapKey = wc.id + ":" + feat;
  let st = __privCssState.get(mapKey);
  if (!st) {
    st = { keys: [], desired: false, cssText: cssText, busy: false };
    __privCssState.set(mapKey, st);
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
      if (wc.isDestroyed()) __privCssState.delete(mapKey);
    }
  })();
}

function __privOverlayRunner(cfg) {
  try {
    ["grace-neuro-page-style", "grace-neuro-warm-overlay", "grace-neuro-ruler-top", "grace-neuro-ruler-bot", "grace-neuro-ruler-band"].forEach(function (oid) {
      var oldEl = document.getElementById(oid);
      if (oldEl) oldEl.remove();
    });
    var host = document.documentElement || document.body;
    if (!host) return;

    var baseEl = document.getElementById("grace-priv-base-overlay");
    if (cfg.master) {
      if (!baseEl) {
        baseEl = document.createElement("div");
        baseEl.id = "grace-priv-base-overlay";
        baseEl.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483643;background:rgba(15,23,42,0.06);backdrop-filter:saturate(84%) contrast(94%) brightness(95%);-webkit-backdrop-filter:saturate(84%) contrast(94%) brightness(95%);";
        host.appendChild(baseEl);
      }
    } else if (baseEl) {
      baseEl.remove();
    }

    var warmEl = document.getElementById("grace-priv-warm-overlay");
    if (cfg.warmPaper) {
      if (!warmEl) {
        warmEl = document.createElement("div");
        warmEl.id = "grace-priv-warm-overlay";
        warmEl.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483644;background:rgba(255,174,72,0.14);backdrop-filter:sepia(26%) saturate(88%) brightness(95%);-webkit-backdrop-filter:sepia(26%) saturate(88%) brightness(95%);";
        host.appendChild(warmEl);
      }
    } else if (warmEl) {
      warmEl.remove();
    }

    var rTop = document.getElementById("grace-priv-ruler-top");
    var rBot = document.getElementById("grace-priv-ruler-bot");
    var h = (typeof cfg.rulerHeight === "number" && cfg.rulerHeight >= 48 && cfg.rulerHeight <= 240) ? Math.round(cfg.rulerHeight) : 110;
    if (cfg.readingRuler) {
      window.__gracePrivRulerH = h;
      if (typeof window.__gracePrivRulerY !== "number") {
        window.__gracePrivRulerY = Math.round(window.innerHeight * 0.42);
      }
      if (!rTop) {
        rTop = document.createElement("div");
        rTop.id = "grace-priv-ruler-top";
        rTop.style.cssText = "position:fixed;left:0;right:0;top:0;height:0;background:rgba(8,10,16,0.48);border-bottom:2px solid rgba(212,175,95,0.78);pointer-events:none;z-index:2147483645;";
        rBot = document.createElement("div");
        rBot.id = "grace-priv-ruler-bot";
        rBot.style.cssText = "position:fixed;left:0;right:0;bottom:0;top:100vh;background:rgba(8,10,16,0.48);border-top:2px solid rgba(212,175,95,0.78);pointer-events:none;z-index:2147483645;";
        host.appendChild(rTop);
        host.appendChild(rBot);
      }
      var updatePos = function () {
        var curH = window.__gracePrivRulerH || 110;
        var y = typeof window.__gracePrivRulerY === "number" ? window.__gracePrivRulerY : Math.round(window.innerHeight * 0.42);
        var topH = Math.max(0, Math.round(y - curH / 2));
        var botTop = Math.min(window.innerHeight, topH + curH);
        var rt = document.getElementById("grace-priv-ruler-top");
        var rb = document.getElementById("grace-priv-ruler-bot");
        if (rt) rt.style.height = topH + "px";
        if (rb) rb.style.top = botTop + "px";
      };
      if (!window.__gracePrivRulerMove) {
        window.__gracePrivRulerMove = function (ev) {
          window.__gracePrivRulerY = ev.clientY;
          updatePos();
        };
        window.addEventListener("mousemove", window.__gracePrivRulerMove, { passive: true });
      }
      updatePos();
    } else {
      if (window.__gracePrivRulerMove) {
        window.removeEventListener("mousemove", window.__gracePrivRulerMove);
        window.__gracePrivRulerMove = null;
      }
      if (rTop) rTop.remove();
      if (rBot) rBot.remove();
    }

    if (cfg.reduceMotion) {
      if (!window.__gracePrivFreezeTimer) {
        var freezeFn = function () {
          try {
            document.querySelectorAll("video").forEach(function (v) {
              if (!v.closest("#movie_player") && !v.closest(".html5-video-player") && !v.paused) {
                try { v.pause(); } catch (e) {}
              }
            });
          } catch (e) {}
        };
        freezeFn();
        window.__gracePrivFreezeTimer = setInterval(freezeFn, 600);
      }
    } else if (window.__gracePrivFreezeTimer) {
      clearInterval(window.__gracePrivFreezeTimer);
      window.__gracePrivFreezeTimer = null;
    }

    if (cfg.forceUnmuteDom) {
      document.querySelectorAll("video,audio").forEach(function (m) {
        if (m.muted) m.muted = false;
      });
    }
  } catch (e) {}
}

function __privBuildOverlayScript(p, forceUnmuteDom) {
  const active = Boolean(p && p.master);
  const cfg = {
    master: active,
    reduceMotion: active && Boolean(p.reduceMotion),
    warmPaper: active && Boolean(p.warmPaper),
    readingRuler: active && Boolean(p.readingRuler),
    rulerHeight: (p && typeof p.rulerHeight === "number" && p.rulerHeight >= 48 && p.rulerHeight <= 240) ? Math.round(p.rulerHeight) : 110,
    forceUnmuteDom: Boolean(forceUnmuteDom)
  };
  return "(" + __privOverlayRunner.toString() + ")(" + JSON.stringify(cfg) + ");";
}

function __privApplyToWcV3(wc, forceUnmuteDom) {
  if (!wc || wc.isDestroyed()) return;
  const u = (typeof wc.getURL === "function" ? (wc.getURL() || "") : "").toLowerCase();
  if (!u.startsWith("http://") && !u.startsWith("https://")) return;
  const active = Boolean(privNeuroPrefs.master);
  __privToggleCssV3(wc, "base", active, __PRIV_BASE_CSS);
  __privToggleCssV3(wc, "anim", active && Boolean(privNeuroPrefs.reduceMotion), __PRIV_REDUCE_MOTION_CSS);
  __privToggleCssV3(wc, "typo", active && Boolean(privNeuroPrefs.calmTypography), __PRIV_CALM_TYPO_CSS);
  wc.executeJavaScript(__privBuildOverlayScript(privNeuroPrefs, forceUnmuteDom), true).catch(() => {});
  if (active && privNeuroPrefs.muteByDefault) {
    if (typeof wc.setAudioMuted === "function") wc.setAudioMuted(true);
  } else {
    if (typeof wc.setAudioMuted === "function") wc.setAudioMuted(false);
  }
}

function __privSyncAllWebviewsV3(forceUnmuteDom) {
  try {
    const _el = require("electron");
    const _wcMod = _el.webContents;
    const allWc = (_wcMod && typeof _wcMod.getAllWebContents === "function") ? _wcMod.getAllWebContents() : [];
    let applied = 0;
    for (const wc of allWc) {
      if (!wc || wc.isDestroyed()) continue;
      if (privWin && !privWin.isDestroyed() && privWin.webContents && wc.id === privWin.webContents.id) continue;
      const u = (typeof wc.getURL === "function" ? (wc.getURL() || "") : "").toLowerCase();
      if (!u.startsWith("http://") && !u.startsWith("https://")) continue;
      __privApplyToWcV3(wc, forceUnmuteDom);
      applied++;
    }
    __privLog("[SYNC_V3]", { applied, prefs: privNeuroPrefs });
  } catch (err) {
    __privLog("[SYNC_V3_ERR]", { message: err && err.message ? err.message : String(err) });
  }
}
function __privSyncAllWebviews(forceUnmuteDom) { return __privSyncAllWebviewsV3(forceUnmuteDom); }

function __privToggleKeyV3(wc, keyName, msgOn, msgOff) {
  if (!privNeuroPrefs.master) privNeuroPrefs.master = true;
  privNeuroPrefs[keyName] = !privNeuroPrefs[keyName];
  __privSyncAllWebviewsV3(false);
  if (privWin && !privWin.isDestroyed() && privWin.webContents && !privWin.webContents.isDestroyed()) {
    privWin.webContents.send("grace-neuro-prefs-changed", Object.assign({}, privNeuroPrefs));
  }
  const isOn = Boolean(privNeuroPrefs.master && privNeuroPrefs[keyName]);
  try { if (typeof showShortcutToast === "function") showShortcutToast(wc, isOn ? msgOn : msgOff, isOn); } catch {}
}

global.__privApplyToWcV3 = __privApplyToWcV3;
global.__privSyncAllWebviewsV3 = __privSyncAllWebviewsV3;
global.__privToggleKeyV3 = __privToggleKeyV3;

if (!global.__gracePrivV3Hooked) {
  global.__gracePrivV3Hooked = true;
  app.on("web-contents-created", (_ev, wc) => {
    try {
      const hook = () => __privApplyToWcV3(wc, false);
      wc.on("dom-ready", hook);
      wc.on("did-finish-load", hook);
      wc.on("did-navigate-in-page", hook);
      wc.on("destroyed", () => {
        __privCssState.delete(wc.id + ":base");
        __privCssState.delete(wc.id + ":anim");
        __privCssState.delete(wc.id + ":typo");
      });
    } catch {}
  });
}

try { ipcMain.removeHandler("grace-neuro-get-prefs"); } catch {}
ipcMain.handle("grace-neuro-get-prefs", () => Object.assign({}, privNeuroPrefs));

try { ipcMain.removeHandler("grace-neuro-set-prefs"); } catch {}
ipcMain.handle("grace-neuro-set-prefs", (_e, next) => {
  const prevMute = Boolean(privNeuroPrefs.master && privNeuroPrefs.muteByDefault);
  privNeuroPrefs = Object.assign({}, privNeuroPrefs, next || {});
  const nextMute = Boolean(privNeuroPrefs.master && privNeuroPrefs.muteByDefault);
  const turnedOff = (!nextMute && prevMute);
  __privLog("[SET_PREFS_V3]", { next, result: privNeuroPrefs });
  __privSyncAllWebviewsV3(turnedOff);
  if (privWin && !privWin.isDestroyed() && privWin.webContents && !privWin.webContents.isDestroyed()) {
    privWin.webContents.send("grace-neuro-prefs-changed", Object.assign({}, privNeuroPrefs));
  }
  return Object.assign({}, privNeuroPrefs);
});

if (privWin && !privWin.isDestroyed() && privWin.webContents && !privWin.webContents.isDestroyed()) {
  privWin.webContents.once("did-finish-load", () => {
    try { privWin.webContents.send("grace-neuro-prefs-changed", Object.assign({}, privNeuroPrefs)); } catch {}
  });
}
__privLog("[INIT_V3]", { file: __filename, prefs: privNeuroPrefs });
  privWin.on('closed', async () => {
    privWin = null;
    try {
      await incogSes.clearStorageData();
      await incogSes.clearCache();
    } catch {}
    app.quit();
  });
});

app.on('window-all-closed', () => app.quit());

/* GRACE_PRIVATE_READONLY_BANNERS_V1_START */
{
  const { pathToFileURL: __privPathToFileURL } = require("url");
  function __privReadSharedBannersRO() {
    try {
      const dir = path.join(MAIN_USER_DATA, "custom-banners");
      const fp = path.join(dir, "grace-banners.json");
      if (!fs.existsSync(fp)) return {};
      const raw = JSON.parse(fs.readFileSync(fp, "utf8"));
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
      const out = {};
      for (let i = 0; i < 12; i++) {
        const k = String(i);
        const it = raw[k];
        if (!it || typeof it !== "object") continue;
        const posY = (typeof it.posY === "number" && Number.isFinite(it.posY)) ? Math.max(0, Math.min(100, Math.round(it.posY))) : null;
        let src = null;
        if (it.file && typeof it.file === "string") {
          const safeName = path.basename(it.file);
          const full = path.join(dir, safeName);
          if (fs.existsSync(full)) src = __privPathToFileURL(full).href + "?v=" + (it.updatedAt || 1);
        }
        if (src || posY !== null) {
          out[k] = { src, posY, pos: posY !== null ? ("center " + posY + "%") : null, custom: true };
        }
      }
      return out;
    } catch { return {}; }
  }
  function __privPushBannersToIncogHome(wc) {
    try {
      if (!wc || wc.isDestroyed()) return;
      const u = (typeof wc.getURL === "function" ? (wc.getURL() || "") : "").toLowerCase();
      if (!u.includes("incognito.html")) return;
      const map = __privReadSharedBannersRO();
      wc.executeJavaScript("if(typeof window.__graceApplyCustomBanners===\"function\")window.__graceApplyCustomBanners(" + JSON.stringify(map) + ");", true).catch(() => {});
    } catch {}
  }
  if (!global.__gracePrivBannersHooked) {
    global.__gracePrivBannersHooked = true;
    app.on("web-contents-created", (_ev, wc) => {
      try {
        wc.on("dom-ready", () => __privPushBannersToIncogHome(wc));
        wc.on("did-finish-load", () => __privPushBannersToIncogHome(wc));
      } catch {}
    });
  }
}
/* GRACE_PRIVATE_READONLY_BANNERS_V1_END */

/* GRACE_PRIVATE_READONLY_DASHBOARD_V1_START */
{
  function __privReadSharedDashboardPrefsRO() {
    try {
      const fp = path.join(MAIN_USER_DATA, "grace-dashboard-prefs.json");
      if (!fs.existsSync(fp)) return { blocks: { clock: true, banner: true, almanac: true }, almanacMode: "calm", customAlmanac: {} };
      const parsed = JSON.parse(fs.readFileSync(fp, "utf8"));
      return (parsed && typeof parsed === "object") ? parsed : {};
    } catch { return {}; }
  }
  function __privPushDashPrefsToIncogHome(wc) {
    try {
      if (!wc || wc.isDestroyed()) return;
      const u = (typeof wc.getURL === "function" ? (wc.getURL() || "") : "").toLowerCase();
      if (!u.includes("incognito.html")) return;
      const prefs = __privReadSharedDashboardPrefsRO();
      wc.executeJavaScript("if(typeof window.__graceApplyDashboardPrefs===\"function\")window.__graceApplyDashboardPrefs(" + JSON.stringify(prefs) + ");", true).catch(() => {});
    } catch {}
  }
  if (!global.__gracePrivDashPrefsHooked) {
    global.__gracePrivDashPrefsHooked = true;
    app.on("web-contents-created", (_ev, wc) => {
      try {
        wc.on("dom-ready", () => __privPushDashPrefsToIncogHome(wc));
        wc.on("did-finish-load", () => __privPushDashPrefsToIncogHome(wc));
      } catch {}
    });
  }
}
/* GRACE_PRIVATE_READONLY_DASHBOARD_V1_END */
