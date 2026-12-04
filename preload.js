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
    const { ipcRenderer: _pipIpc, webFrame: _pipFrame } = require('electron');
    if (typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
      const _pipToken = 'grace_pip_' + Math.random().toString(36).slice(2) + Date.now().toString(36);

      window.addEventListener('message', (event) => {
        if (event.source !== window || !event.data || event.data.__gracePipToken !== _pipToken) return;
        if (event.data.channel === 'grace-pip:focus-sender-tab') {
          _pipIpc.send('grace-pip:focus-sender-tab');
        }
      });

      const installDocPip = function(TOKEN) {
        if (window.__gracePipMainWorldInstalled) return;
        window.__gracePipMainWorldInstalled = true;

        const nativeRequestPiP = HTMLVideoElement.prototype.requestPictureInPicture;
        let activeSession = null;

        function formatTime(sec) {
          if (!Number.isFinite(sec) || sec < 0) return '0:00';
          const total = Math.floor(sec);
          const h = Math.floor(total / 3600);
          const m = Math.floor((total % 3600) / 60);
          const s = String(total % 60).padStart(2, '0');
          return h > 0 ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
        }

        function mountPlaceholder(video, onRestoreClick) {
          const old = document.getElementById('__grace_pip_stage_placeholder');
          if (old) old.remove();

          const host = video.closest('#movie_player, .html5-video-player') || video.parentElement;
          if (!host) return null;

          let prevPos;
          if (window.getComputedStyle(host).position === 'static') {
            prevPos = host.style.position || '';
            host.style.position = 'relative';
          }

          const overlay = document.createElement('div');
          overlay.id = '__grace_pip_stage_placeholder';
          overlay.style.cssText = 'position:absolute;inset:0;z-index:2147483646;background:#0E0D11;color:#E2E8F0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;font-family:"Segoe UI",system-ui,sans-serif;text-align:center;padding:16px;pointer-events:auto;';

          const svgNS = 'http://www.w3.org/2000/svg';
          const svg = document.createElementNS(svgNS, 'svg');
          svg.setAttribute('width', '36');
          svg.setAttribute('height', '36');
          svg.setAttribute('viewBox', '0 0 24 24');
          svg.setAttribute('fill', 'none');
          svg.setAttribute('stroke', '#A78BFA');
          svg.setAttribute('stroke-width', '1.75');

          const r1 = document.createElementNS(svgNS, 'rect');
          r1.setAttribute('x', '2'); r1.setAttribute('y', '4'); r1.setAttribute('width', '20'); r1.setAttribute('height', '16'); r1.setAttribute('rx', '2.5');
          const r2 = document.createElementNS(svgNS, 'rect');
          r2.setAttribute('x', '11'); r2.setAttribute('y', '11'); r2.setAttribute('width', '9'); r2.setAttribute('height', '7'); r2.setAttribute('rx', '1.2');
          r2.setAttribute('fill', 'rgba(139,92,246,0.28)');
          svg.appendChild(r1);
          svg.appendChild(r2);

          const label = document.createElement('div');
          label.style.cssText = 'font-size:14px;font-weight:600;color:#F5F2EB;';
          label.textContent = 'Reproduzindo em Picture-in-Picture';

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.style.cssText = 'background:#282532;color:#F5F2EB;border:1px solid #4C4463;border-radius:8px;padding:7px 14px;font-size:12.5px;font-weight:500;cursor:pointer;';
          btn.textContent = 'Voltar vídeo para a guia';
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            onRestoreClick();
          });

          overlay.appendChild(svg);
          overlay.appendChild(label);
          overlay.appendChild(btn);
          host.appendChild(overlay);

          return () => {
            overlay.remove();
            if (prevPos !== undefined) {
              if (prevPos) host.style.position = prevPos;
              else host.style.removeProperty('position');
            }
          };
        }

        HTMLVideoElement.prototype.requestPictureInPicture = async function() {
          if (!window.documentPictureInPicture || typeof window.documentPictureInPicture.requestWindow !== 'function') {
            return nativeRequestPiP.call(this);
          }

          const video = this;
          if (activeSession) {
            if (activeSession.video === video && activeSession.pipWin && !activeSession.pipWin.closed) {
              return activeSession.pipWin;
            }
            activeSession.close(false);
          }

          const origParent = video.parentNode;
          const origNextSibling = video.nextSibling;
          const origStyleCss = video.style.cssText;
          const origControls = video.controls;
          const wasPaused = video.paused;

          let pipWin;
          try {
            pipWin = await window.documentPictureInPicture.requestWindow({ width: 460, height: 318 });
          } catch (_) {
            return nativeRequestPiP.call(video);
          }

          const pipDoc = pipWin.document;
          pipDoc.title = document.title || 'Grace PiP';

          const styleEl = pipDoc.createElement('style');
          styleEl.textContent = [
            '* { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }',
            'html, body { width: 100%; height: 100%; background: #17161A; color: #F5F2EB; font-family: "Segoe UI", system-ui, sans-serif; overflow: hidden; display: flex; flex-direction: column; }',
            '#stage { position: relative; flex: 1; background: #0E0D11; display: flex; align-items: center; justify-content: center; overflow: hidden; min-height: 0; }',
            '#stage video { width: 100% !important; height: 100% !important; max-width: 100% !important; max-height: 100% !important; position: static !important; inset: auto !important; left: 0 !important; top: 0 !important; transform: none !important; object-fit: contain !important; background: #0E0D11 !important; display: block !important; opacity: 1 !important; visibility: visible !important; }',
            '.top-bar { position: absolute; top: 0; left: 0; right: 0; height: 34px; padding: 0 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; background: linear-gradient(to bottom, rgba(14,13,17,0.92), transparent); opacity: 0; transition: opacity 0.16s ease; z-index: 10; }',
            'body:hover .top-bar, body:focus-within .top-bar { opacity: 1; }',
            '.video-title { font-size: 11.5px; color: #E2E8F0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
            '.top-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }',
            '.pill-btn { background: rgba(33,30,45,0.92); color: #F5F2EB; border: 1px solid rgba(255,255,255,0.16); border-radius: 6px; padding: 3px 8px; font-size: 11px; cursor: pointer; }',
            '.pill-btn:hover { background: #6D28D9; border-color: #8B5CF6; }',
            '.controls { background: #1D1B24; border-top: 1px solid #2E2A3A; padding: 8px 12px 10px; display: flex; flex-direction: column; gap: 7px; flex-shrink: 0; }',
            '.scrubber-row { display: flex; align-items: center; gap: 8px; }',
            'input[type="range"] { -webkit-appearance: none; appearance: none; flex: 1; height: 5px; border-radius: 999px; background: #3A3548; outline: none; cursor: pointer; }',
            'input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 13px; height: 13px; border-radius: 50%; background: #A78BFA; border: 2px solid #F5F2EB; cursor: pointer; }',
            '.time-label { font-family: Consolas, monospace; font-size: 11px; color: #B8B3C8; min-width: 82px; text-align: right; }',
            '.transport { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
            '.transport-center { display: flex; align-items: center; gap: 8px; }',
            '.ctrl-btn { background: #282532; color: #F5F2EB; border: 1px solid #3B364A; border-radius: 6px; padding: 4px 10px; font-size: 12px; cursor: pointer; }',
            '.ctrl-btn:hover { background: #363144; }',
            '.ctrl-btn.primary { background: #6D28D9; border-color: #8B5CF6; font-weight: 600; min-width: 78px; }',
            '.ctrl-btn.primary:hover { background: #7C3AED; }'
          ].join('
');
          pipDoc.head.appendChild(styleEl);

          const stage = pipDoc.createElement('div');
          stage.id = 'stage';

          const topBar = pipDoc.createElement('div');
          topBar.className = 'top-bar';
          const titleSpan = pipDoc.createElement('span');
          titleSpan.className = 'video-title';
          titleSpan.textContent = document.title || 'Grace Picture-in-Picture';

          const topActions = pipDoc.createElement('div');
          topActions.className = 'top-actions';
          const btnReturn = pipDoc.createElement('button');
          btnReturn.type = 'button';
          btnReturn.className = 'pill-btn';
          btnReturn.textContent = 'Voltar à guia';
          const btnClose = pipDoc.createElement('button');
          btnClose.type = 'button';
          btnClose.className = 'pill-btn';
          btnClose.textContent = '✕';
          topActions.appendChild(btnReturn);
          topActions.appendChild(btnClose);
          topBar.appendChild(titleSpan);
          topBar.appendChild(topActions);
          stage.appendChild(topBar);

          const controls = pipDoc.createElement('div');
          controls.className = 'controls';

          const scrubberRow = pipDoc.createElement('div');
          scrubberRow.className = 'scrubber-row';
          const scrubber = pipDoc.createElement('input');
          scrubber.type = 'range';
          scrubber.min = '0';
          scrubber.max = '100';
          scrubber.step = '0.1';
          scrubber.value = '0';
          const timeLabel = pipDoc.createElement('span');
          timeLabel.className = 'time-label';
          timeLabel.textContent = '0:00 / 0:00';
          scrubberRow.appendChild(scrubber);
          scrubberRow.appendChild(timeLabel);

          const transport = pipDoc.createElement('div');
          transport.className = 'transport';

          const btnMute = pipDoc.createElement('button');
          btnMute.type = 'button';
          btnMute.className = 'ctrl-btn';
          btnMute.textContent = video.muted ? 'Mudo' : 'Som';

          const centerGroup = pipDoc.createElement('div');
          centerGroup.className = 'transport-center';
          const btnBack = pipDoc.createElement('button');
          btnBack.type = 'button';
          btnBack.className = 'ctrl-btn';
          btnBack.textContent = '-10s';
          const btnPlay = pipDoc.createElement('button');
          btnPlay.type = 'button';
          btnPlay.className = 'ctrl-btn primary';
          btnPlay.textContent = video.paused ? 'Reproduzir' : 'Pausar';
          const btnForward = pipDoc.createElement('button');
          btnForward.type = 'button';
          btnForward.className = 'ctrl-btn';
          btnForward.textContent = '+10s';
          centerGroup.appendChild(btnBack);
          centerGroup.appendChild(btnPlay);
          centerGroup.appendChild(btnForward);

          const btnRate = pipDoc.createElement('button');
          btnRate.type = 'button';
          btnRate.className = 'ctrl-btn';
          btnRate.textContent = (video.playbackRate || 1) + 'x';

          transport.appendChild(btnMute);
          transport.appendChild(centerGroup);
          transport.appendChild(btnRate);

          controls.appendChild(scrubberRow);
          controls.appendChild(transport);

          pipDoc.body.appendChild(stage);
          pipDoc.body.appendChild(controls);

          const cleanupPlaceholder = mountPlaceholder(video, () => {
            if (activeSession) activeSession.close(false);
          });

          video.controls = false;
          stage.appendChild(video);
          if (!wasPaused && video.paused) {
            video.play().catch(() => {});
          }

          let isSeeking = false;
          let restored = false;

          function paintProgress(val, max) {
            const pct = max > 0 ? Math.min(100, Math.max(0, (val / max) * 100)) : 0;
            scrubber.style.background = 'linear-gradient(to right, #8B5CF6 ' + pct + '%, #3A3548 ' + pct + '%)';
          }

          function syncUi() {
            if (restored) return;
            titleSpan.textContent = document.title || 'Grace Picture-in-Picture';
            btnPlay.textContent = video.paused ? 'Reproduzir' : 'Pausar';
            btnMute.textContent = video.muted ? 'Mudo' : 'Som';
            btnRate.textContent = (video.playbackRate || 1) + 'x';

            const dur = video.duration;
            const cur = video.currentTime || 0;
            if (Number.isFinite(dur) && dur > 0) {
              scrubber.disabled = false;
              scrubber.max = String(dur);
              if (!isSeeking) {
                scrubber.value = String(cur);
                timeLabel.textContent = formatTime(cur) + ' / ' + formatTime(dur);
                paintProgress(cur, dur);
              }
            } else {
              scrubber.disabled = true;
              timeLabel.textContent = 'AO VIVO';
              paintProgress(100, 100);
            }
          }

          const videoEvents = ['timeupdate', 'play', 'pause', 'loadedmetadata', 'durationchange', 'volumechange', 'ratechange', 'seeking', 'seeked'];
          videoEvents.forEach((ev) => video.addEventListener(ev, syncUi));
          syncUi();

          scrubber.addEventListener('pointerdown', () => { isSeeking = true; });
          scrubber.addEventListener('input', () => {
            const target = Number(scrubber.value);
            const dur = Number.isFinite(video.duration) ? video.duration : 0;
            timeLabel.textContent = formatTime(target) + ' / ' + formatTime(dur);
            paintProgress(target, dur);
            if (Number.isFinite(target)) video.currentTime = target;
          });
          const endSeek = () => { isSeeking = false; syncUi(); };
          scrubber.addEventListener('change', endSeek);
          pipWin.addEventListener('pointerup', endSeek);

          btnPlay.addEventListener('click', () => {
            if (video.paused) video.play().catch(() => {});
            else video.pause();
          });
          btnBack.addEventListener('click', () => {
            video.currentTime = Math.max(0, (video.currentTime || 0) - 10);
          });
          btnForward.addEventListener('click', () => {
            const dur = Number.isFinite(video.duration) ? video.duration : ((video.currentTime || 0) + 10);
            video.currentTime = Math.min(dur, (video.currentTime || 0) + 10);
          });
          btnMute.addEventListener('click', () => {
            video.muted = !video.muted;
          });
          const rates = [1, 1.25, 1.5, 2, 0.75];
          btnRate.addEventListener('click', () => {
            const idx = rates.indexOf(video.playbackRate);
            video.playbackRate = rates[(idx + 1) % rates.length];
          });

          pipWin.addEventListener('keydown', (e) => {
            if (e.code === 'Space') {
              e.preventDefault();
              if (video.paused) video.play().catch(() => {});
              else video.pause();
            } else if (e.code === 'ArrowLeft') {
              video.currentTime = Math.max(0, (video.currentTime || 0) - 5);
            } else if (e.code === 'ArrowRight') {
              const dur = Number.isFinite(video.duration) ? video.duration : ((video.currentTime || 0) + 5);
              video.currentTime = Math.min(dur, (video.currentTime || 0) + 5);
            } else if (e.code === 'KeyM') {
              video.muted = !video.muted;
            }
          });

          function restore(focusTab) {
            if (restored) return;
            restored = true;
            activeSession = null;
            videoEvents.forEach((ev) => video.removeEventListener(ev, syncUi));
            if (typeof cleanupPlaceholder === 'function') cleanupPlaceholder();

            const keepPlaying = !video.paused;
            video.style.cssText = origStyleCss;
            video.controls = origControls;
            if (origParent && origParent.isConnected) {
              if (origNextSibling && origNextSibling.parentNode === origParent) {
                origParent.insertBefore(video, origNextSibling);
              } else {
                origParent.appendChild(video);
              }
            }
            window.dispatchEvent(new Event('resize'));
            if (keepPlaying && video.paused) {
              video.play().catch(() => {});
            }
            if (focusTab) {
              window.postMessage({ __gracePipToken: TOKEN, channel: 'grace-pip:focus-sender-tab' }, '*');
            }
          }

          btnReturn.addEventListener('click', () => {
            restore(true);
            try { pipWin.close(); } catch (_) {}
          });
          btnClose.addEventListener('click', () => {
            try { pipWin.close(); } catch (_) {}
          });
          pipWin.addEventListener('pagehide', () => restore(false));
          window.addEventListener('beforeunload', () => {
            try { pipWin.close(); } catch (_) {}
          }, { once: true });

          activeSession = {
            video,
            pipWin,
            close: (focusTab) => {
              restore(focusTab);
              try { pipWin.close(); } catch (_) {}
            }
          };

          return pipWin;
        };
      };

      const mainWorldHook = '(' + installDocPip.toString() + ')(' + JSON.stringify(_pipToken) + ');';
      _pipFrame.executeJavaScript(mainWorldHook, true).catch(() => {});
    }
  }
  /* GRACE_CUSTOM_PIP_PRELOAD_V1_END */
