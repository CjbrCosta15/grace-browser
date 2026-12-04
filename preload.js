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
        const { channel, payload } = event.data;
        if (
          channel === 'grace-pip:open' ||
          channel === 'grace-pip:state' ||
          channel === 'grace-pip:rtc-to-pip' ||
          channel === 'grace-pip:need-fallback' ||
          channel === 'grace-pip:close-request'
        ) {
          _pipIpc.send(channel, payload);
        }
      });

      _pipIpc.on('grace-pip:rtc-from-pip', (_e, signal) => {
        window.postMessage({ __gracePipToken: _pipToken, direction: 'to-page', channel: 'rtc', payload: signal }, '*');
      });

      _pipIpc.on('grace-pip:command', (_e, command) => {
        window.postMessage({ __gracePipToken: _pipToken, direction: 'to-page', channel: 'command', payload: command }, '*');
      });

      const mainWorldHook = `
        (function(TOKEN) {
          if (window.__gracePipMainWorldInstalled) return;
          window.__gracePipMainWorldInstalled = true;

          let activeVideo = null;
          let maskedHost = null;
          let peer = null;
          let pendingCandidates = [];
          let cleanupListeners = null;
          let lastStateSentAt = 0;

          function sendToPreload(channel, payload) {
            window.postMessage({ __gracePipToken: TOKEN, channel, payload }, '*');
          }

          function removePagePipOverlay() {
            const oldOverlay = document.getElementById('__grace_pip_stage_placeholder');
            if (oldOverlay) oldOverlay.remove();

            if (maskedHost) {
              if (maskedHost.dataset.gracePrevPos !== undefined) {
                if (maskedHost.dataset.gracePrevPos) {
                  maskedHost.style.position = maskedHost.dataset.gracePrevPos;
                } else {
                  maskedHost.style.removeProperty('position');
                }
                delete maskedHost.dataset.gracePrevPos;
              }
              maskedHost = null;
            }
          }

          function mountPagePipOverlay(video) {
            removePagePipOverlay();
            if (!video) return;

            const host = video.closest('#movie_player, .html5-video-player') || video.parentElement;
            if (!host) return;

            maskedHost = host;
            // Mantem o <video> pintado no compositor (sem opacity:0) coberto pelo overlay opaco
            const computedPos = window.getComputedStyle(host).position;
            if (computedPos === 'static') {
              host.dataset.gracePrevPos = host.style.position || '';
              host.style.position = 'relative';
            }

            const overlay = document.createElement('div');
            overlay.id = '__grace_pip_stage_placeholder';
            overlay.style.cssText = [
              'position:absolute',
              'inset:0',
              'z-index:2147483646',
              'background:#0E0D11',
              'color:#E2E8F0',
              'display:flex',
              'flex-direction:column',
              'align-items:center',
              'justify-content:center',
              'gap:12px',
              'font-family:"Segoe UI",system-ui,sans-serif',
              'text-align:center',
              'padding:16px',
              'pointer-events:auto'
            ].join(';');

            const svgNS = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(svgNS, 'svg');
            svg.setAttribute('width', '36');
            svg.setAttribute('height', '36');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('fill', 'none');
            svg.setAttribute('stroke', '#A78BFA');
            svg.setAttribute('stroke-width', '1.75');

            const rectOuter = document.createElementNS(svgNS, 'rect');
            rectOuter.setAttribute('x', '2');
            rectOuter.setAttribute('y', '4');
            rectOuter.setAttribute('width', '20');
            rectOuter.setAttribute('height', '16');
            rectOuter.setAttribute('rx', '2.5');

            const rectInner = document.createElementNS(svgNS, 'rect');
            rectInner.setAttribute('x', '11');
            rectInner.setAttribute('y', '11');
            rectInner.setAttribute('width', '9');
            rectInner.setAttribute('height', '7');
            rectInner.setAttribute('rx', '1.2');
            rectInner.setAttribute('fill', 'rgba(139,92,246,0.28)');

            svg.appendChild(rectOuter);
            svg.appendChild(rectInner);

            const titleDiv = document.createElement('div');
            titleDiv.style.cssText = 'font-size:14px;font-weight:600;color:#F5F2EB;';
            titleDiv.textContent = 'Reproduzindo em Picture-in-Picture';

            const restoreBtn = document.createElement('button');
            restoreBtn.type = 'button';
            restoreBtn.id = '__grace_pip_restore_btn';
            restoreBtn.style.cssText = [
              'background:#282532',
              'color:#F5F2EB',
              'border:1px solid #4C4463',
              'border-radius:8px',
              'padding:7px 14px',
              'font-size:12.5px',
              'font-weight:500',
              'cursor:pointer'
            ].join(';');
            restoreBtn.textContent = 'Voltar v\\u00eddeo para a guia';

            overlay.appendChild(svg);
            overlay.appendChild(titleDiv);
            overlay.appendChild(restoreBtn);

            overlay.addEventListener('click', (e) => {
              e.stopPropagation();
              if (e.target && e.target.id === '__grace_pip_restore_btn') {
                sendToPreload('grace-pip:close-request', {});
              }
            });

            host.appendChild(overlay);
          }

          function cleanupSession() {
            removePagePipOverlay();
            if (typeof cleanupListeners === 'function') {
              cleanupListeners();
              cleanupListeners = null;
            }
            if (peer) {
              try { peer.close(); } catch (_) {}
              peer = null;
            }
            pendingCandidates = [];
            activeVideo = null;
            lastStateSentAt = 0;
          }

          async function waitForVideoReady(video) {
            if (video.readyState >= 2 && video.videoWidth > 0) return;
            await new Promise((resolve) => {
              let done = false;
              const finish = () => {
                if (done) return;
                done = true;
                video.removeEventListener('loadeddata', finish);
                video.removeEventListener('playing', finish);
                resolve();
              };
              video.addEventListener('loadeddata', finish);
              video.addEventListener('playing', finish);
              setTimeout(finish, 900);
            });
          }

          async function startWebRtcStream(video) {
            if (peer) {
              try { peer.close(); } catch (_) {}
              peer = null;
            }
            pendingCandidates = [];

            await waitForVideoReady(video);

            const stream = typeof video.captureStream === 'function'
              ? video.captureStream(24)
              : (typeof video.mozCaptureStream === 'function' ? video.mozCaptureStream(24) : null);

            if (!stream) {
              removePagePipOverlay();
              sendToPreload('grace-pip:need-fallback', {});
              return;
            }

            const videoTracks = stream.getVideoTracks();
            if (!videoTracks.length) {
              removePagePipOverlay();
              sendToPreload('grace-pip:need-fallback', {});
              return;
            }

            const track = videoTracks[0];
            if (track && typeof track.applyConstraints === 'function') {
              try {
                await track.applyConstraints({
                  width: { max: 640 },
                  height: { max: 360 },
                  frameRate: { max: 24 }
                });
              } catch (_) {}
            }

            peer = new RTCPeerConnection({ iceServers: [] });
            videoTracks.forEach((t) => {
              const sender = peer.addTrack(t, stream);
              if (sender && typeof sender.getParameters === 'function' && typeof sender.setParameters === 'function') {
                try {
                  const params = sender.getParameters();
                  if (params && Array.isArray(params.encodings) && params.encodings[0]) {
                    params.encodings[0].maxBitrate = 700000;
                    params.encodings[0].maxFramerate = 24;
                    sender.setParameters(params).catch(() => {});
                  }
                } catch (_) {}
              }
            });

            peer.onicecandidate = (e) => {
              if (e.candidate) {
                sendToPreload('grace-pip:rtc-to-pip', {
                  type: 'candidate',
                  candidate: e.candidate.toJSON()
                });
              }
            };

            peer.onconnectionstatechange = () => {
              if (!peer) return;
              if (peer.connectionState === 'failed' || peer.connectionState === 'disconnected') {
                removePagePipOverlay();
                sendToPreload('grace-pip:need-fallback', {});
              }
            };

            const offer = await peer.createOffer();
            await peer.setLocalDescription(offer);
            sendToPreload('grace-pip:rtc-to-pip', {
              type: 'offer',
              sdp: peer.localDescription.toJSON()
            });
          }

          function buildStatePayload(video) {
            return {
              title: document.title || 'Grace Picture-in-Picture',
              currentTime: video.currentTime || 0,
              duration: video.duration || 0,
              paused: video.paused,
              muted: video.muted,
              playbackRate: video.playbackRate || 1
            };
          }

          function bindVideoEvents(video) {
            const pushState = (evt) => {
              if (!activeVideo) return;
              const now = Date.now();
              const evtType = evt && evt.type ? evt.type : 'manual';
              if (evtType === 'timeupdate' && (now - lastStateSentAt) < 320) return;
              lastStateSentAt = now;
              sendToPreload('grace-pip:state', buildStatePayload(activeVideo));
            };
            const events = ['timeupdate', 'play', 'pause', 'loadedmetadata', 'seeked', 'volumechange', 'ratechange'];
            events.forEach((evt) => video.addEventListener(evt, pushState));
            pushState();
            return () => events.forEach((evt) => video.removeEventListener(evt, pushState));
          }

          HTMLVideoElement.prototype.requestPictureInPicture = async function() {
            cleanupSession();
            activeVideo = this;
            try { mountPagePipOverlay(this); } catch (_) { removePagePipOverlay(); }

            sendToPreload('grace-pip:open', buildStatePayload(this));
            cleanupListeners = bindVideoEvents(this);

            try {
              await startWebRtcStream(this);
            } catch (_) {
              removePagePipOverlay();
              sendToPreload('grace-pip:need-fallback', {});
            }
            return {};
          };

          window.addEventListener('message', async (event) => {
            if (event.source !== window || !event.data || event.data.__gracePipToken !== TOKEN || event.data.direction !== 'to-page') return;
            const { channel, payload } = event.data;

            if (channel === 'rtc' && payload) {
              if (payload.type === 'ready' && activeVideo) {
                try {
                  await startWebRtcStream(activeVideo);
                } catch (_) {
                  removePagePipOverlay();
                  sendToPreload('grace-pip:need-fallback', {});
                }
                return;
              }
              if (!peer) return;
              try {
                if (payload.type === 'answer' && payload.sdp) {
                  await peer.setRemoteDescription(new RTCSessionDescription(payload.sdp));
                  for (const cand of pendingCandidates) {
                    await peer.addIceCandidate(new RTCIceCandidate(cand));
                  }
                  pendingCandidates = [];
                } else if (payload.type === 'candidate' && payload.candidate) {
                  if (peer.remoteDescription) {
                    await peer.addIceCandidate(new RTCIceCandidate(payload.candidate));
                  } else {
                    pendingCandidates.push(payload.candidate);
                  }
                }
              } catch (_) {}
            } else if (channel === 'command' && payload) {
              if (payload.action === 'cleanup') {
                cleanupSession();
                return;
              }
              if (payload.action === 'fallback-active') {
                removePagePipOverlay();
                return;
              }
              if (!activeVideo) return;
              if (payload.action === 'seek' && Number.isFinite(payload.value)) {
                activeVideo.currentTime = Math.max(0, Math.min(payload.value, activeVideo.duration || payload.value));
              } else if (payload.action === 'toggle-play') {
                if (activeVideo.paused) activeVideo.play().catch(() => {});
                else activeVideo.pause();
              } else if (payload.action === 'skip' && Number.isFinite(payload.value)) {
                const target = (activeVideo.currentTime || 0) + payload.value;
                activeVideo.currentTime = Math.max(0, Math.min(target, activeVideo.duration || target));
              } else if (payload.action === 'toggle-mute') {
                activeVideo.muted = !activeVideo.muted;
              } else if (payload.action === 'set-rate' && Number.isFinite(payload.value)) {
                activeVideo.playbackRate = payload.value;
              }
            }
          });
        })(${JSON.stringify(_pipToken)});
      `;

      _pipFrame.executeJavaScript(mainWorldHook, true).catch(() => {});
    }
  }
  /* GRACE_CUSTOM_PIP_PRELOAD_V1_END */
