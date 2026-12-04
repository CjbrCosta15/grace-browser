const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

const TOP_BAR_H = 0;
const CONTROLS_H = 0;

let pipWindow = null;
let pipView = null;
let sourceWebContents = null;
let pollTimer = null;
let pendingFocusTab = false;
let initialized = false;
let ctrlApi = null;

function registerPipIpc(getMainWindow, onReturnToTab, resolveViewByWebContents, onRestoreView) {
  if (initialized && ctrlApi) return ctrlApi;
  initialized = true;

  
  function notifyMainPipState(isActive) {
    const mainWin = typeof getMainWindow === 'function' ? getMainWindow() : null;
    if (!mainWin || mainWin.isDestroyed()) return;
    try {
      mainWin.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('grace:pip-status', { detail: { active: ${Boolean(isActive)} } }));`).catch(() => {});
    } catch (_) {}
  }

  function syncPipViewBounds() {
    if (!pipWindow || pipWindow.isDestroyed() || !pipView || !pipView.webContents || pipView.webContents.isDestroyed()) {
      return;
    }
    const [cw, ch] = pipWindow.getContentSize();
    const bounds = { x: 0, y: 0, width: Math.max(240, cw), height: Math.max(135, ch) };
    pipView._lastBounds = bounds;
    try {
      if (typeof pipView.setAutoResize === 'function') {
        pipView.setAutoResize({ width: false, height: false, horizontal: false, vertical: false });
      }
      pipView.setBounds(bounds);
    } catch (_) {}
  }

  async function setVideoFillMode(wc, enable) {
    if (!wc || wc.isDestroyed()) return;
    const script = enable
      ? `(() => {
          const collectVideos = (root) => {
            const list = Array.from(root.querySelectorAll('video'));
            for (const el of root.querySelectorAll('*')) {
              if (el.shadowRoot) list.push(...collectVideos(el.shadowRoot));
            }
            return list;
          };
          const videos = collectVideos(document);
          const video = videos.find(v => !v.paused && v.readyState >= 2)
            || videos.find(v => v.readyState >= 1 && v.videoWidth > 0)
            || videos[0];
          if (!video) return false;
          const wasPaused = video.paused;
          if (!video.dataset.gracePipSaved) {
            video.dataset.gracePipSaved = '1';
            video.dataset.gracePipStyle = video.getAttribute('style') || '';
            video.dataset.gracePipControls = video.controls ? '1' : '0';
          }
          document.querySelectorAll('video[data-grace-pip-active]').forEach(v => {
            if (v !== video) v.removeAttribute('data-grace-pip-active');
          });
          video.setAttribute('data-grace-pip-active', '1');
          video.controls = false;

          document.addEventListener('enterpictureinpicture', (e) => {
            try { e.preventDefault(); } catch (_) {}
            if (document.pictureInPictureElement && document.exitPictureInPicture) {
              document.exitPictureInPicture().catch(() => {});
            }
          }, true);
  

          document.querySelectorAll('[data-grace-pip-anc]').forEach(el => el.removeAttribute('data-grace-pip-anc'));
          let anc = video.parentElement;
          while (anc && anc !== document.body && anc !== document.documentElement) {
            anc.setAttribute('data-grace-pip-anc', '1');
            anc = anc.parentElement;
          }

          let st = document.getElementById('__grace_pip_fill_style');
          if (!st) {
            st = document.createElement('style');
            st.id = '__grace_pip_fill_style';
            (document.head || document.documentElement).appendChild(st);
          }
          st.textContent = [
            'html, body { overflow: hidden !important; background: #0E0D11 !important; margin: 0 !important; padding: 0 !important; width: 100vw !important; height: 100vh !important; }',
            '[data-grace-pip-anc="1"] { transform: none !important; contain: none !important; filter: none !important; perspective: none !important; overflow: visible !important; }',
            'video[data-grace-pip-active="1"] {
      position: fixed !important;
      inset: 0 !important;
      width: 100vw !important;
      height: 100vh !important;
      margin: 0 !important;
      padding: 0 !important;
      transform: none !important;
      object-fit: cover !important;
      background: #000000 !important;
      z-index: 2147483647 !important;
      display: block !important;
      opacity: 1 !important;
      visibility: visible !important;
    }',
            '#masthead-container, ytd-masthead, .ytp-chrome-top, .ytp-chrome-bottom, .ytp-gradient-top, .ytp-gradient-bottom, .ytp-bezel, .ytp-pause-overlay, .ytp-ce-element, .ytp-paid-content-overlay, .iv-branding, .annotation, .ytp-cards-button, .ytp-watermark { display: none !important; opacity: 0 !important; pointer-events: none !important; }'
          ].join(' ');

          try {
            const mp = document.getElementById('movie_player');
            if (mp && typeof mp.getAvailableQualityLevels === 'function') {
              const levels = mp.getAvailableQualityLevels() || [];
              const best = levels.find(q => q !== 'auto') || levels[0];
              if (best) {
                if (typeof mp.setPlaybackQualityRange === 'function') mp.setPlaybackQualityRange(best, best);
                if (typeof mp.setPlaybackQuality === 'function') mp.setPlaybackQuality(best);
              }
            }
          } catch (_) {}

          if (!wasPaused && video.paused) video.play().catch(() => {});
          return true;
        })()`
      : `(() => {
          const st = document.getElementById('__grace_pip_fill_style');
          if (st) st.remove();
          document.querySelectorAll('[data-grace-pip-anc]').forEach(el => el.removeAttribute('data-grace-pip-anc'));
          document.querySelectorAll('video[data-grace-pip-saved="1"]').forEach(v => {
            const origStyle = v.dataset.gracePipStyle || '';
            if (origStyle) v.setAttribute('style', origStyle);
            else v.removeAttribute('style');
            v.controls = v.dataset.gracePipControls === '1';
            v.removeAttribute('data-grace-pip-saved');
            v.removeAttribute('data-grace-pip-active');
            delete v.dataset.gracePipStyle;
            delete v.dataset.gracePipControls;
          });
          try {
            const mp = document.getElementById('movie_player');
            if (mp && typeof mp.getAvailableQualityLevels === 'function' && typeof mp.setPlaybackQualityRange === 'function') {
              const levels = mp.getAvailableQualityLevels() || [];
              const best = levels.find(q => q !== 'auto') || 'hd1080';
              const lowest = levels.filter(q => q !== 'auto').pop() || 'tiny';
              mp.setPlaybackQualityRange(lowest, best);
            }
          } catch (_) {}
          window.dispatchEvent(new Event('resize'));
          return true;
        })()`;
    try {
      await wc.executeJavaScript(script, true);
    } catch (_) {}
  }

  async function pollVideoState() {
    if (!pipWindow || pipWindow.isDestroyed() || !sourceWebContents || sourceWebContents.isDestroyed()) return;
    try {
      const state = await sourceWebContents.executeJavaScript(`(() => {
        const v = document.querySelector('video[data-grace-pip-active="1"]') || document.querySelector('video');
        if (!v) return null;
        return {
          title: document.title || 'Grace Picture-in-Picture',
          paused: Boolean(v.paused),
          currentTime: Number(v.currentTime) || 0,
          duration: Number.isFinite(v.duration) ? v.duration : 0,
          muted: Boolean(v.muted),
          playbackRate: Number(v.playbackRate) || 1
        };
      })()`);
      if (state && pipWindow && !pipWindow.isDestroyed()) {
        pipWindow.webContents.send('grace-pip:state', state);
      }
    } catch (_) {}
  }

  function restoreViewToMain(focusTab) {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    const viewToRestore = pipView;
    const wcToRestore = sourceWebContents;
    pipView = null;
    sourceWebContents = null;

    if (pipWindow && !pipWindow.isDestroyed() && viewToRestore) {
      try { pipWindow.contentView.removeChildView(viewToRestore); } catch (_) {}
    }

    if (wcToRestore && !wcToRestore.isDestroyed()) {
      setVideoFillMode(wcToRestore, false);
    }

    if (viewToRestore && viewToRestore.webContents && !viewToRestore.webContents.isDestroyed()) {
      viewToRestore._lastBounds = null;
      if (typeof onRestoreView === 'function') {
        try { onRestoreView(viewToRestore, focusTab); } catch (_) {}
      }
    }

    if (focusTab) {
      const mainWin = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (mainWin && !mainWin.isDestroyed()) {
        if (mainWin.isMinimized()) mainWin.restore();
        mainWin.show();
        mainWin.focus();
      }
      if (typeof onReturnToTab === 'function' && wcToRestore && !wcToRestore.isDestroyed()) {
        try { onReturnToTab(wcToRestore); } catch (_) {}
      }
      if (wcToRestore && !wcToRestore.isDestroyed()) {
        try { wcToRestore.focus(); } catch (_) {}
      }
    }
  }

  async function openPipForView(targetView) {
    if (!targetView || !targetView.webContents || targetView.webContents.isDestroyed()) {
      return { ok: false, reason: 'no-view' };
    }

    const wc = targetView.webContents;
    if (pipWindow && !pipWindow.isDestroyed() && pipView === targetView) {
      pipWindow.show();
      pipWindow.focus();
      syncPipViewBounds();
      return { ok: true, mode: 'focused' };
    }

    let hasVideo = false;
    try {
      hasVideo = await wc.executeJavaScript(`(() => {
        const collect = (r) => {
          const a = Array.from(r.querySelectorAll('video'));
          for (const el of r.querySelectorAll('*')) if (el.shadowRoot) a.push(...collect(el.shadowRoot));
          return a;
        };
        return collect(document).length > 0;
      })()`);
    } catch (_) {}

    if (!hasVideo) {
      return { ok: false, reason: 'no-video' };
    }

    if (pipWindow && !pipWindow.isDestroyed()) {
      pendingFocusTab = false;
      try { pipWindow.close(); } catch (_) {}
    }

    const mainWin = typeof getMainWindow === 'function' ? getMainWindow() : null;
    if (mainWin && !mainWin.isDestroyed()) {
      try { mainWin.contentView.removeChildView(targetView); } catch (_) {}
    }

    pipView = targetView;
    sourceWebContents = wc;
    pendingFocusTab = false;

    try { wc.setBackgroundThrottling(false); } catch (_) {}

    const wa = screen.getPrimaryDisplay().workArea;
    const winW = 480;
    const winH = 270;
    const winX = Math.max(wa.x + 16, wa.x + wa.width - winW - 24);
    const winY = Math.max(wa.y + 16, wa.y + wa.height - winH - 24);

    pipWindow = new BrowserWindow({
      x: winX,
      y: winY,
      width: winW,
      height: winH,
      minWidth: 360,
      minHeight: 270,
      useContentSize: true,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: false,
      resizable: true,
      maximizable: false,
      fullscreenable: false,
      backgroundColor: '#17161A',
      webPreferences: {
        preload: path.join(__dirname, 'pip-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    });

    pipWindow.setAlwaysOnTop(true, 'floating');
    await pipWindow.loadFile(path.join(__dirname, 'pip.html'));

    pipWindow.contentView.addChildView(targetView);
    syncPipViewBounds();
    setTimeout(syncPipViewBounds, 60);
    setTimeout(syncPipViewBounds, 200);
    await setVideoFillMode(wc, true);
    pollVideoState();

    pipWindow.on('resize', syncPipViewBounds);
    notifyMainPipState(true);
    pipWindow.on('closed', () => {
      const shouldFocus = pendingFocusTab;
      pendingFocusTab = false;
      pipWindow = null;
      notifyMainPipState(false);
      restoreViewToMain(shouldFocus);
    });

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(pollVideoState, 250);

    return { ok: true, mode: 'entered' };
  }

  function closePip(focusTab = false) {
    if (pipWindow && !pipWindow.isDestroyed()) {
      pendingFocusTab = Boolean(focusTab);
      pipWindow.close();
      return;
    }
    restoreViewToMain(Boolean(focusTab));
  }

  ipcMain.on('grace-pip:request-open', async (event) => {
    if (typeof resolveViewByWebContents === 'function') {
      const v = resolveViewByWebContents(event.sender);
      if (v) await openPipForView(v);
    }
  });

  ipcMain.on('grace-pip:request-close', () => {
    closePip(false);
  });

  ipcMain.on('grace-pip:control', async (_event, payload) => {
    if (!payload || !payload.action) return;
    if (payload.action === 'return-to-tab') {
      closePip(true);
      return;
    }
    if (!sourceWebContents || sourceWebContents.isDestroyed()) return;

    const action = payload.action;
    const val = Number(payload.value || 0);
    try {
      await sourceWebContents.executeJavaScript(`(() => {
        const v = document.querySelector('video[data-grace-pip-active="1"]') || document.querySelector('video');
        if (!v) return;
        const act = ${JSON.stringify(action)};
        const num = ${JSON.stringify(val)};
        if (act === 'toggle-play') {
          if (v.paused) v.play().catch(() => {});
          else v.pause();
        } else if (act === 'seek') {
          if (Number.isFinite(num)) v.currentTime = Math.max(0, num);
        } else if (act === 'skip') {
          const dur = Number.isFinite(v.duration) ? v.duration : ((v.currentTime || 0) + num);
          v.currentTime = Math.max(0, Math.min(dur, (v.currentTime || 0) + num));
        } else if (act === 'toggle-mute') {
          v.muted = !v.muted;
        } else if (act === 'cycle-rate') {
          const rates = [1, 1.25, 1.5, 2, 0.75];
          const idx = rates.indexOf(v.playbackRate);
          v.playbackRate = rates[(idx + 1) % rates.length];
        }
      })()`, true);
      pollVideoState();
    } catch (_) {}
  });

  ctrlApi = {
    openPipForView,
    closePip,
    syncPipViewBounds,
    isPipOpenFor: (wc) => {
      if (!pipWindow || pipWindow.isDestroyed() || !sourceWebContents || sourceWebContents.isDestroyed()) return false;
      if (!wc) return true;
      return sourceWebContents === wc;
    }
  };

  return ctrlApi;
}

module.exports = { registerPipIpc };


// === GRACE BRAVE-STYLE PIP HUD AUTO-HOOK ===
(function () {
  try {
    const { app, BrowserWindow } = require("electron");
    const hudFile = path.join(__dirname, "pip-hud.js");
    function attachHudToWebContents(wc, win) {
      if (!wc || wc.isDestroyed()) return;
      try { wc.setBackgroundThrottling(false); } catch (_) {}
      const inject = function () {
        if (!wc || wc.isDestroyed()) return;
        if (!win || win.isDestroyed()) return;
        const b = win.getBounds();
        if (b.width > 960) return;
        try {
          const code = fs.readFileSync(hudFile, "utf8");
          wc.executeJavaScript(code).catch(function () {});
        } catch (_) {}
      };
      if (!wc.__graceBraveHudAttached) {
        wc.__graceBraveHudAttached = true;
        wc.on("did-finish-load", inject);
        wc.on("did-navigate-in-page", inject);
        wc.on("dom-ready", inject);
        wc.on("console-message", function () {
          const args = Array.prototype.slice.call(arguments);
          const msg = (typeof args[0] === "object" && args[0] !== null && "message" in args[0]) ? args[0].message : args[2];
          if (typeof msg !== "string" || msg.indexOf("__GRACE_PIP_CMD__:") !== 0) return;
          const parts = msg.slice("__GRACE_PIP_CMD__:".length).split(":");
          const cmd = parts[0];
          const targetWin = BrowserWindow.fromWebContents(wc) || win;
          if (!targetWin || targetWin.isDestroyed()) return;
          if (cmd === "close" || cmd === "return") {
            wc.executeJavaScript("if (window.__graceCleanupPip) window.__graceCleanupPip();").catch(function () {});
            targetWin.close();
          } else if (cmd === "minimize") {
            targetWin.minimize();
          } else if (cmd === "move") {
            const dx = parseInt(parts[1] || "0", 10);
            const dy = parseInt(parts[2] || "0", 10);
            if (!Number.isNaN(dx) && !Number.isNaN(dy)) {
              const pos = targetWin.getPosition();
              targetWin.setPosition(pos[0] + dx, pos[1] + dy);
            }
          }
        });
      }
      inject();
      setTimeout(inject, 350);
      setTimeout(inject, 1000);
    }
    app.on("browser-window-created", function (_ev, win) {
      setTimeout(function () {
        if (!win || win.isDestroyed()) return;
        const b = win.getBounds();
        if (b.width <= 960 && b.height <= 620) {
          try { win.setAspectRatio(16 / 9); } catch (_) {}
          const scanViews = function () {
            if (!win || win.isDestroyed()) return;
            try {
              if (win.contentView && Array.isArray(win.contentView.children)) {
                win.contentView.children.forEach(function (child) {
                  if (child && child.webContents) attachHudToWebContents(child.webContents, win);
                });
              }
            } catch (_) {}
            if (win.webContents) attachHudToWebContents(win.webContents, win);
          };
          scanViews();
          const scanTimer = setInterval(scanViews, 600);
          win.on("closed", function () { clearInterval(scanTimer); });
          win.on("close", function () {
            try {
              if (win.contentView && Array.isArray(win.contentView.children)) {
                win.contentView.children.forEach(function (child) {
                  if (child && child.webContents && !child.webContents.isDestroyed()) {
                    child.webContents.executeJavaScript("if (window.__graceCleanupPip) window.__graceCleanupPip();").catch(function () {});
                  }
                });
              }
            } catch (_) {}
          });
        }
      }, 120);
    });
  } catch (_) {}
})();
