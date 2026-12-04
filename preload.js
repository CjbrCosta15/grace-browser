const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ninja', {
  // Abas
  getTabs: () => ipcRenderer.invoke('get-tabs'),
  createTab: () => ipcRenderer.invoke('create-tab'),
  closeTab: (id) => ipcRenderer.invoke('close-tab', id),
  closeActiveTab: () => ipcRenderer.send('close-active-tab'),
  switchTab: (id) => ipcRenderer.invoke('switch-tab', id),
  reorderTabs: (orderedIds) => ipcRenderer.invoke('reorder-tabs', orderedIds),
  navigate: (id, url) => ipcRenderer.invoke('navigate', id, url),
  goBack: (id) => ipcRenderer.invoke('go-back', id),
  goForward: (id) => ipcRenderer.invoke('go-forward', id),
  reload: (id) => ipcRenderer.invoke('reload', id),

  // Favoritos
  getBookmarks: () => ipcRenderer.invoke('get-bookmarks'),
  addBookmark: (bookmark) => ipcRenderer.invoke('add-bookmark', bookmark),
  removeBookmark: (id) => ipcRenderer.invoke('remove-bookmark', id),
  reorderBookmarks: (orderedIds) => ipcRenderer.invoke('reorder-bookmarks', orderedIds),
  showBookmarksOverflow: (extras, x, y) => ipcRenderer.invoke('show-bookmarks-overflow', { extras, x, y }),

  // Histórico
  getHistory: () => ipcRenderer.invoke('get-history'),
  clearHistory: () => ipcRenderer.invoke('clear-history'),
  searchHistory: (query) => ipcRenderer.invoke('search-history', query),

  // Layout dinâmico
  updateViewOffset: (offset, isFocusMode) => ipcRenderer.invoke('update-view-offset', offset, isFocusMode),
  setSidePanelWidth: (width) => ipcRenderer.invoke('set-side-panel-width', width),

  // Modo Leitura Pemberley
  setReaderMode: (tabId, css) => ipcRenderer.invoke('set-reader-mode', tabId, css),

  // === ESTADO UNIFICADO DE UI (correção definitiva de sincronização) ===
  onStateUpdated: (callback) => {
    ipcRenderer.on('state-updated', (_event, state) => callback(state));
  },

  // Auto-focus na barra de endereços (enviado pelo main.js quando aba ativa é newtab)
  onFocusUrlBar: (callback) => {
    ipcRenderer.on('focus-url-bar', () => callback());
  },

  // Modo Leitura Literária do Dashboard (toggle via botão Leitura quando aba ativa é newtab)
  onToggleDashboardReaderMode: (callback) => {
    ipcRenderer.on('toggle-dashboard-reader-mode', () => callback());
  },
  toggleDashboardReaderMode: () => {
    ipcRenderer.send('toggle-dashboard-reader-mode');
  },

  // Listeners legados (mantidos para compatibilidade)
  onTabUpdated: (callback) => {
    ipcRenderer.on('tab-updated', (e, data) => callback(data));
  },
  onTabSwitched: (callback) => {
    ipcRenderer.on('tab-switched', (e, id) => callback(id));
  },
  onFocusAddressBar: (callback) => {
    ipcRenderer.on('focus-address-bar', () => callback());
  },
  onBookmarksUpdated: (callback) => {
    ipcRenderer.on('bookmarks-updated', (e, bookmarks) => callback(bookmarks));
  },
  onHistoryUpdated: (callback) => {
    ipcRenderer.on('history-updated', (e, history) => callback(history));
  },
  onToggleHistoryPanel: (callback) => {
    ipcRenderer.on('toggle-history-panel', () => callback());
  },
  onToggleFocusMode: (callback) => {
    ipcRenderer.on('toggle-focus-mode', () => callback());
  },

  // === 4 MELHORIAS EXCLUSIVAS + COFRE DE SESSÃO ===
  // Amplificador de Áudio Nativo (Web Audio API)
  cycleAudioBoost: () => ipcRenderer.invoke('cycle-audio-boost'),
  getAudioBoostLevel: () => ipcRenderer.invoke('get-audio-boost-level'),

  // YouTube Sem distrações (TDAH)
  injectYoutubeClean: (tabId) => ipcRenderer.invoke('inject-youtube-clean', tabId),
  removeYoutubeClean: (tabId) => ipcRenderer.invoke('remove-youtube-clean', tabId),

  // Régua de Leitura (Linha Guia TDAH)
  enableReadingRuler: (tabId) => ipcRenderer.invoke('enable-reading-ruler', tabId),
  disableReadingRuler: (tabId) => ipcRenderer.invoke('disable-reading-ruler', tabId),

  // Cofre de Sessão (Salvar/Restaurar)
  saveVaultSession: () => ipcRenderer.invoke('save-vault-session'),
  saveVaultWithNotebook: (notebookText) => ipcRenderer.invoke('save-vault-with-notebook', notebookText),
  restoreVaultSession: () => ipcRenderer.invoke('restore-vault-session'),

  // Contador de rastreadores bloqueados (URL Sanitizer)
  getTrackersBlocked: () => ipcRenderer.invoke('get-trackers-blocked'),

  // Menu de Contexto das Abas
  duplicateTab: (tabId) => ipcRenderer.invoke('duplicate-tab', tabId),
  muteTab: (tabId) => ipcRenderer.invoke('mute-tab', tabId),
  closeOtherTabs: (exceptTabId) => ipcRenderer.invoke('close-other-tabs', exceptTabId),
  showTabContextMenu: (tabId) => ipcRenderer.send('show-tab-context-menu', tabId),

  // Importador de Favoritos do Brave
  importBraveBookmarks: () => ipcRenderer.invoke('import-brave-bookmarks'),

  // Picture-in-Picture (PiP)
  togglePip: (tabId) => ipcRenderer.invoke('toggle-pip', tabId),

  // Tela Dividida (Split View)
  setSplitView: (enable) => ipcRenderer.invoke('set-split-view', enable),

  // Grifar e Salvar em Notas
  highlightAndSaveToNotes: (tabId, text) => ipcRenderer.invoke('highlight-and-save-to-notes', tabId, text),

  // Brain Quick Bar — ajustar TOP_OFFSET da WebContentsView
  setBrainBarOffset: (isOpen) => ipcRenderer.invoke('set-brain-bar-offset', isOpen),

  // Sincronização de Streaks Diárias (newtab ↔ barra superior)
  syncDailyStreaks: (state) => ipcRenderer.invoke('sync-daily-streaks', state),
  getDailyStreaks: () => ipcRenderer.invoke('get-daily-streaks'),
  onStreaksUpdated: (callback) => ipcRenderer.on('streaks-updated', (_e, state) => callback(state)),

  // Guardião de Contas a Pagar (bills)
  getBills: () => ipcRenderer.invoke('get-bills'),
  saveBills: (bills) => ipcRenderer.invoke('save-bills', bills),
  syncDailyStatus: (payload) => ipcRenderer.invoke('sync-daily-status', payload),
  onDailyStatusUpdated: (callback) => ipcRenderer.on('daily-status-updated', (_e, payload) => callback(payload)),

  // Cofre de Senhas Criptografado (safeStorage / DPAPI)
  saveCredential: (domain, username, password) => ipcRenderer.invoke('save-credential', domain, username, password),
  getCredential: (domain) => ipcRenderer.invoke('get-credential', domain),
  autofillLogin: (tabId) => ipcRenderer.invoke('autofill-login', tabId),
  listCredentials: () => ipcRenderer.invoke('list-credentials'),
  removeCredential: (domain) => ipcRenderer.invoke('remove-credential', domain),

  // Listeners IPC do Main Process (Menu de Contexto → TTS / Caderno)
  onSpeakSelection: (callback) => {
    ipcRenderer.on('speak-selection', (_event, text) => callback(text));
  },
  onAppendToNotebook: (callback) => {
    ipcRenderer.on('append-to-notebook', (_event, citation) => callback(citation));
  },

  // Funções IPC para testes E2E (usam invoke compatível com ipcMain.handle)
  testCreateTab: () => ipcRenderer.invoke('test-create-tab'),
  testCloseLastTab: () => ipcRenderer.invoke('test-close-last-tab'),
  testGetTabCount: () => ipcRenderer.invoke('test-get-tab-count'),
  testGetBookmarkCount: () => ipcRenderer.invoke('test-get-bookmark-count'),
  testExecShell: (code) => ipcRenderer.invoke('test-exec-shell', code),
  testExecView: (code) => ipcRenderer.invoke('test-exec-view', code),
  testGetActiveUrl: () => ipcRenderer.invoke('test-get-active-url'),
  testGetActiveTitle: () => ipcRenderer.invoke('test-get-active-title'),
  testGetTabDomCount: () => ipcRenderer.invoke('test-get-tab-dom-count'),
  testIsThemeLoaded: () => ipcRenderer.invoke('test-is-theme-loaded'),
});

;try {
  const { contextBridge, ipcRenderer } = require('electron');
  contextBridge.exposeInMainWorld('graceSapBridge', {
    toggleSapStudyMode: () => ipcRenderer.invoke('toggle-sap-study-mode'),
    createIncognitoTab: (url) => ipcRenderer.invoke('create-incognito-tab', url),
    translateSapText: (text) => ipcRenderer.invoke('translate-sap-text', text),
    setTabSearchOffset: (isOpen) => ipcRenderer.invoke('set-tab-search-offset', isOpen)
  });
} catch (e) {}


// === GRACE_OMNIBOX_PRELOAD ===
{
  const { contextBridge: _cb, ipcRenderer: _ipc } = require('electron');
  _cb.exposeInMainWorld('graceOmniboxAPI', {
    query: (q) => _ipc.invoke('omnibox-query', q),
    setOffset: (px) => _ipc.invoke('set-omnibox-offset', px),
    removeHistory: (u) => _ipc.invoke('remove-history-url', u),
    switchTab: (id) => _ipc.invoke('omnibox-switch-tab', id),
    navigate: (target) => _ipc.invoke('omnibox-navigate', target)
  });
}

// === GRACE_NEURO_PRELOAD ===
{
  const { contextBridge: _ncb, ipcRenderer: _nipc } = require('electron');
  _ncb.exposeInMainWorld('graceNeuroAPI', {
    setRightDrawer: (w) => _nipc.invoke('set-right-drawer-width', w),
    getNeuroPrefs: () => _nipc.invoke('grace-neuro-get-prefs'),
    setNeuroPrefs: (prefs) => _nipc.invoke('grace-neuro-set-prefs', prefs),
    onNeuroPrefsChanged: (cb) => {
      const fn = (_e, prefs) => { if (typeof cb === 'function') cb(prefs); };
      _nipc.on('grace-neuro-prefs-changed', fn);
      return () => _nipc.removeListener('grace-neuro-prefs-changed', fn);
    }
  });
}

/* GRACE_BANNERS_PRELOAD_V1_START */
{
  const { contextBridge: _bcb, ipcRenderer: _bipc } = require("electron");
  _bcb.exposeInMainWorld("graceBannersAPI", {
    getBanners: () => _bipc.invoke("grace-get-custom-banners"),
    pickBanner: (monthIdx) => _bipc.invoke("grace-pick-custom-banner", monthIdx),
    setPosition: (monthIdx, posY) => _bipc.invoke("grace-set-banner-position", monthIdx, posY),
    resetBanner: (monthIdx) => _bipc.invoke("grace-reset-custom-banner", monthIdx),
    onBannersUpdated: (cb) => {
      const fn = (_e, data) => { if (typeof cb === "function") cb(data); };
      _bipc.on("grace-banners-updated", fn);
      return () => _bipc.removeListener("grace-banners-updated", fn);
    }
  });
}
/* GRACE_BANNERS_PRELOAD_V1_END */

/* GRACE_DASHBOARD_PRELOAD_V1_START */
{
  const { contextBridge: _dcb, ipcRenderer: _dipc } = require("electron");
  _dcb.exposeInMainWorld("graceDashboardAPI", {
    getPrefs: () => _dipc.invoke("grace-get-dashboard-prefs"),
    setPrefs: (patch) => _dipc.invoke("grace-set-dashboard-prefs", patch),
    onPrefsChanged: (cb) => {
      const fn = (_e, data) => { if (typeof cb === "function") cb(data); };
      _dipc.on("grace-dashboard-prefs-changed", fn);
      return () => _dipc.removeListener("grace-dashboard-prefs-changed", fn);
    }
  });
}
/* GRACE_DASHBOARD_PRELOAD_V1_END */

/* GRACE_COMPANION_PRELOAD_V1_START */
{
  const { contextBridge: _ccb, ipcRenderer: _cipc } = require('electron');
  _ccb.exposeInMainWorld('graceCompanionAPI', {
    getInfo: () => _cipc.invoke('grace-companion-get-info'),
    rotatePin: () => _cipc.invoke('grace-companion-rotate-pin'),
    syncState: (patch) => _cipc.invoke('grace-companion-sync-state', patch),
    openPairWindow: () => _cipc.invoke('grace-companion-open-pair'),
    onTimerCommand: (cb) => {
      const fn = (_e, action) => { if (typeof cb === 'function') cb(action); };
      _cipc.on('grace-companion-timer-cmd', fn);
      return () => _cipc.removeListener('grace-companion-timer-cmd', fn);
    },
    onStateRequest: (cb) => {
      const fn = () => { if (typeof cb === 'function') cb(); };
      _cipc.on('grace-companion-request-state', fn);
      return () => _cipc.removeListener('grace-companion-request-state', fn);
    }
  });
}
/* GRACE_COMPANION_PRELOAD_V1_END */

/* GRACE_ABOUT_PRELOAD_V1_START */
{
  const { contextBridge: _acb, ipcRenderer: _aipc } = require('electron');
  _acb.exposeInMainWorld('graceAboutAPI', {
    open: () => _aipc.invoke('grace-open-about')
  });
}
/* GRACE_ABOUT_PRELOAD_V1_END */

/* GRACE_CUSTOM_PIP_PRELOAD_V1_START */
  {
    const { ipcRenderer: _pipIpc, webFrame: _pipFrame } = require("electron");
    if (typeof window !== "undefined" && (window.location.protocol === "http:" || window.location.protocol === "https:")) {
      const _pipToken = "grace_pip_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      window.addEventListener("message", (event) => {
        if (event.source !== window || !event.data || event.data.__gracePipToken !== _pipToken) return;
        if (event.data.channel === "grace-pip:request-open") {
          _pipIpc.send("grace-pip:request-open");
        } else if (event.data.channel === "grace-pip:request-close") {
          _pipIpc.send("grace-pip:request-close");
        }
      });
      const bridgeScript = "(" + (function installPagePipBridge(TOKEN) {
  if (window.__gracePipPageBridgeInstalled) return;
  window.__gracePipPageBridgeInstalled = true;

  HTMLVideoElement.prototype.requestPictureInPicture = async function() {
    window.postMessage({ __gracePipToken: TOKEN, channel: 'grace-pip:request-open' }, '*');
    return {};
  };

  if (typeof Document !== 'undefined' && Document.prototype) {
    Document.prototype.exitPictureInPicture = async function() {
      window.postMessage({ __gracePipToken: TOKEN, channel: 'grace-pip:request-close' }, '*');
    };
  }

  /* GRACE_YT_CTX_PIP_ITEM_V1 */
  function injectGracePipIntoYouTubeMenu(menuEl) {
    if (!menuEl || menuEl.querySelector('.grace-ytp-pip-item')) return;
    const panel = menuEl.classList.contains('ytp-panel-menu') ? menuEl : menuEl.querySelector('.ytp-panel-menu');
    if (!panel) return;
    const items = Array.from(panel.querySelectorAll('.ytp-menuitem'));
    const isPlayerMenu = items.some(it => /miniplayer|loop|estat|stats|nerd|url/i.test(it.textContent || ''));
    if (!isPlayerMenu) return;

    const row = document.createElement('div');
    row.className = 'ytp-menuitem grace-ytp-pip-item';
    row.setAttribute('role', 'menuitem');
    row.setAttribute('tabindex', '0');

    const iconWrap = document.createElement('div');
    iconWrap.className = 'ytp-menuitem-icon';
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('height', '24');
    svg.setAttribute('width', '24');
    svg.setAttribute('viewBox', '0 0 24 24');
    const pathEl = document.createElementNS(svgNS, 'path');
    pathEl.setAttribute('fill', '#ffffff');
    pathEl.setAttribute('d', 'M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z');
    svg.appendChild(pathEl);
    iconWrap.appendChild(svg);

    const label = document.createElement('div');
    label.className = 'ytp-menuitem-label';
    label.textContent = 'Picture-in-Picture';

    const content = document.createElement('div');
    content.className = 'ytp-menuitem-content';

    row.appendChild(iconWrap);
    row.appendChild(label);
    row.appendChild(content);

    row.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const popup = row.closest('.ytp-contextmenu');
      if (popup) popup.style.display = 'none';
      const v = document.querySelector('#movie_player video') || document.querySelector('video');
      if (v && typeof v.requestPictureInPicture === 'function') {
        v.requestPictureInPicture().catch(function () {});
      } else {
        window.postMessage({ __gracePipToken: TOKEN, channel: 'grace-pip:request-open' }, '*');
      }
    }, true);

    const miniItem = items.find(it => /miniplayer/i.test(it.textContent || ''));
    if (miniItem && miniItem.nextSibling) {
      panel.insertBefore(row, miniItem.nextSibling);
    } else {
      panel.appendChild(row);
    }
  }

  const ytCtxObserver = new MutationObserver(function (mutations) {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.classList.contains('ytp-contextmenu') || node.classList.contains('ytp-panel-menu')) {
          injectGracePipIntoYouTubeMenu(node);
        } else if (node.querySelector) {
          const found = node.querySelector('.ytp-contextmenu');
          if (found) injectGracePipIntoYouTubeMenu(found);
        }
      }
      if (m.type === 'attributes' && m.target instanceof HTMLElement && m.target.classList.contains('ytp-contextmenu')) {
        injectGracePipIntoYouTubeMenu(m.target);
      }
    }
  });
  const startObserver = () => {
    if (!document.documentElement) return;
    ytCtxObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  };
  if (document.documentElement) startObserver();
  else window.addEventListener('DOMContentLoaded', startObserver, { once: true });
}).toString() + ")(" + JSON.stringify(_pipToken) + ");";
      _pipFrame.executeJavaScript(bridgeScript, true).catch(() => {});
    }
  }
  /* GRACE_CUSTOM_PIP_PRELOAD_V1_END */
