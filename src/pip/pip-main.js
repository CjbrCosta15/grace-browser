
  function setupGraceBraveHud(targetView) {
    if (!targetView || !targetView.webContents || targetView.webContents.isDestroyed()) return;
    try { targetView.webContents.setBackgroundThrottling(false); } catch (_) {}

    if (!targetView.__graceHudBound) {
      targetView.__graceHudBound = true;
      targetView.webContents.on('console-message', (_ev, _level, message) => {
        if (typeof message !== 'string' || !message.startsWith('__GRACE_PIP_CMD__:')) return;
        const parts = message.slice('__GRACE_PIP_CMD__:'.length).split(':');
        const cmd = parts[0];
        if (!pipWindow || pipWindow.isDestroyed()) return;
        if (cmd === 'close' || cmd === 'return') {
          pipWindow.close();
        } else if (cmd === 'minimize') {
          pipWindow.minimize();
        } else if (cmd === 'move') {
          const dx = parseInt(parts[1] || '0', 10);
          const dy = parseInt(parts[2] || '0', 10);
          if (!Number.isNaN(dx) && !Number.isNaN(dy)) {
            const [wx, wy] = pipWindow.getPosition();
            pipWindow.setPosition(wx + dx, wy + dy);
          }
        }
      });
    }

    const hudScript = `(() => {
      try {
        document.addEventListener('enterpictureinpicture', (e) => {
          try { e.preventDefault(); } catch (_) {}
          if (document.pictureInPictureElement && document.exitPictureInPicture) {
            document.exitPictureInPicture().catch(() => {});
          }
        }, true);
        if (HTMLVideoElement && HTMLVideoElement.prototype) {
          HTMLVideoElement.prototype.requestPictureInPicture = function() {
            return Promise.reject(new DOMException('Blocked duplicate native PiP', 'NotAllowedError'));
          };
        }
      } catch (_) {}

      const force1080p = () => {
        try {
          const mp = document.getElementById('movie_player');
          if (mp && typeof mp.getAvailableQualityLevels === 'function') {
            const levels = mp.getAvailableQualityLevels() || [];
            const target = levels.includes('hd1080') ? 'hd1080' : (levels[0] || 'hd1080');
            if (typeof mp.setPlaybackQualityRange === 'function') {
              mp.setPlaybackQualityRange(target, target);
            }
            if (typeof mp.setPlaybackQuality === 'function') {
              mp.setPlaybackQuality(target);
            }
          }
        } catch (_) {}
      };
      force1080p();
      if (!window.__grace1080Timer) {
        window.__grace1080Timer = setInterval(force1080p, 2500);
      }

      if (document.getElementById('grace-pip-hud-host')) return;

      const host = document.createElement('div');
      host.id = 'grace-pip-hud-host';
      host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
      (document.documentElement || document.body).appendChild(host);

      const shadow = host.attachShadow({ mode: 'open' });

      const style = document.createElement('style');
      style.textContent = \`
        * { box-sizing: border-box; user-select: none; }
        .hud {
          position: fixed;
          inset: 0;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          opacity: 0;
          transition: opacity 0.18s ease;
          pointer-events: none;
        }
        .hud.visible {
          opacity: 1;
        }
        .top-bar {
          pointer-events: auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 10px;
          background: linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0) 100%);
          cursor: grab;
        }
        .top-bar:active { cursor: grabbing; }
        .site-info {
          display: flex;
          align-items: center;
          gap: 6px;
          color: #f4f4f6;
          font-size: 12px;
          font-weight: 500;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .yt-badge {
          width: 16px;
          height: 12px;
          border-radius: 3px;
          background: #ff0033;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .top-actions {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .icon-btn {
          pointer-events: auto;
          border: none;
          background: transparent;
          color: #ffffff;
          width: 28px;
          height: 28px;
          border-radius: 6px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.14s ease, transform 0.1s ease;
        }
        .icon-btn:hover { background: rgba(255,255,255,0.18); }
        .icon-btn:active { transform: scale(0.94); }
        .center-controls {
          pointer-events: none;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 18px;
        }
        .circle-btn {
          pointer-events: auto;
          border: 1px solid rgba(255,255,255,0.16);
          background: rgba(18, 18, 22, 0.72);
          backdrop-filter: blur(6px);
          color: #ffffff;
          width: 38px;
          height: 38px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.15s ease, transform 0.12s ease;
        }
        .circle-btn:hover {
          background: rgba(34, 34, 42, 0.9);
          transform: scale(1.06);
        }
        .circle-btn.play-main {
          width: 48px;
          height: 48px;
        }
        .bottom-bar {
          pointer-events: auto;
          padding: 14px 12px 9px 12px;
          background: linear-gradient(0deg, rgba(0,0,0,0.86) 0%, rgba(0,0,0,0) 100%);
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .timeline-wrap {
          position: relative;
          width: 100%;
          height: 14px;
          display: flex;
          align-items: center;
          cursor: pointer;
        }
        .timeline-track {
          position: relative;
          width: 100%;
          height: 3px;
          background: rgba(255,255,255,0.28);
          border-radius: 99px;
          transition: height 0.12s ease;
        }
        .timeline-wrap:hover .timeline-track { height: 5px; }
        .timeline-fill {
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: 0%;
          background: #ffffff;
          border-radius: 99px;
        }
        .timeline-thumb {
          position: absolute;
          top: 50%;
          left: 0%;
          width: 11px;
          height: 11px;
          border-radius: 50%;
          background: #ffffff;
          transform: translate(-50%, -50%);
          box-shadow: 0 0 6px rgba(0,0,0,0.6);
        }
        .bottom-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          color: #f4f4f6;
          font-size: 11.5px;
          font-variant-numeric: tabular-nums;
        }
        .left-meta, .right-meta {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .hd-pill {
          font-size: 10px;
          font-weight: 700;
          padding: 1px 5px;
          border-radius: 4px;
          background: rgba(255,255,255,0.16);
          color: #ffffff;
          letter-spacing: 0.3px;
        }
        .vol-group {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .vol-slider {
          width: 0px;
          opacity: 0;
          transition: width 0.16s ease, opacity 0.16s ease;
          accent-color: #ffffff;
          cursor: pointer;
        }
        .vol-group:hover .vol-slider {
          width: 58px;
          opacity: 1;
        }
        .click-surface {
          position: fixed;
          inset: 38px 0 54px 0;
          pointer-events: auto;
          z-index: -1;
        }
      \`;
      shadow.appendChild(style);

      const svgNS = 'http://www.w3.org/2000/svg';
      const makeSvg = (w, h, viewBox, paths) => {
        const s = document.createElementNS(svgNS, 'svg');
        s.setAttribute('width', String(w));
        s.setAttribute('height', String(h));
        s.setAttribute('viewBox', viewBox);
        s.setAttribute('fill', 'none');
        paths.forEach((p) => {
          const el = document.createElementNS(svgNS, p.tag || 'path');
          Object.entries(p).forEach(([k, v]) => {
            if (k !== 'tag' && k !== 'text') el.setAttribute(k, String(v));
          });
          if (p.text) el.textContent = p.text;
          s.appendChild(el);
        });
        return s;
      };

      const hud = document.createElement('div');
      hud.className = 'hud visible';

      const clickSurface = document.createElement('div');
      clickSurface.className = 'click-surface';
      hud.appendChild(clickSurface);

      // Top Bar
      const topBar = document.createElement('div');
      topBar.className = 'top-bar';

      const siteInfo = document.createElement('div');
      siteInfo.className = 'site-info';
      const ytBadge = document.createElement('span');
      ytBadge.className = 'yt-badge';
      ytBadge.appendChild(makeSvg(8, 8, '0 0 24 24', [{ d: 'M8 5v14l11-7z', fill: '#fff' }]));
      const domainLabel = document.createElement('span');
      domainLabel.textContent = location.hostname.replace(/^www\./, '') || 'youtube.com';
      siteInfo.append(ytBadge, domainLabel);

      const topActions = document.createElement('div');
      topActions.className = 'top-actions';

      const minBtn = document.createElement('button');
      minBtn.className = 'icon-btn';
      minBtn.title = 'Minimizar';
      minBtn.appendChild(makeSvg(15, 15, '0 0 24 24', [{ d: 'M5 18h14', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }]));

      const backBtn = document.createElement('button');
      backBtn.className = 'icon-btn';
      backBtn.title = 'Voltar ? guia';
      backBtn.appendChild(makeSvg(15, 15, '0 0 24 24', [
        { d: 'M14 4h6v6', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
        { d: 'M20 4L11 13', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' },
        { d: 'M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }
      ]));

      const closeBtn = document.createElement('button');
      closeBtn.className = 'icon-btn';
      closeBtn.title = 'Fechar';
      closeBtn.appendChild(makeSvg(15, 15, '0 0 24 24', [
        { d: 'M6 6l12 12M18 6L6 18', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }
      ]));

      topActions.append(minBtn, backBtn, closeBtn);
      topBar.append(siteInfo, topActions);

      // Center Controls
      const centerControls = document.createElement('div');
      centerControls.className = 'center-controls';

      const back10Btn = document.createElement('button');
      back10Btn.className = 'circle-btn';
      back10Btn.title = 'Voltar 10 segundos';
      back10Btn.appendChild(makeSvg(20, 20, '0 0 24 24', [
        { d: 'M12 5V2L7 6l5 4V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z', fill: '#fff' },
        { tag: 'text', x: '12', y: '15.5', 'text-anchor': 'middle', fill: '#fff', 'font-size': '6.5', 'font-weight': '700', text: '10' }
      ]));

      const playBtn = document.createElement('button');
      playBtn.className = 'circle-btn play-main';
      playBtn.title = 'Reproduzir / Pausar';
      const pauseIcon = makeSvg(22, 22, '0 0 24 24', [
        { tag: 'rect', x: '6', y: '5', width: '4', height: '14', rx: '1', fill: '#fff' },
        { tag: 'rect', x: '14', y: '5', width: '4', height: '14', rx: '1', fill: '#fff' }
      ]);
      const playIcon = makeSvg(22, 22, '0 0 24 24', [
        { d: 'M8 5v14l11-7z', fill: '#fff' }
      ]);
      playBtn.appendChild(pauseIcon);

      const fwd10Btn = document.createElement('button');
      fwd10Btn.className = 'circle-btn';
      fwd10Btn.title = 'Avan?ar 10 segundos';
      fwd10Btn.appendChild(makeSvg(20, 20, '0 0 24 24', [
        { d: 'M12 5V2l5 4-5 4V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z', fill: '#fff' },
        { tag: 'text', x: '12', y: '15.5', 'text-anchor': 'middle', fill: '#fff', 'font-size': '6.5', 'font-weight': '700', text: '10' }
      ]));

      centerControls.append(back10Btn, playBtn, fwd10Btn);

      // Bottom Bar
      const bottomBar = document.createElement('div');
      bottomBar.className = 'bottom-bar';

      const timelineWrap = document.createElement('div');
      timelineWrap.className = 'timeline-wrap';
      const timelineTrack = document.createElement('div');
      timelineTrack.className = 'timeline-track';
      const timelineFill = document.createElement('div');
      timelineFill.className = 'timeline-fill';
      const timelineThumb = document.createElement('div');
      timelineThumb.className = 'timeline-thumb';
      timelineTrack.append(timelineFill, timelineThumb);
      timelineWrap.appendChild(timelineTrack);

      const bottomRow = document.createElement('div');
      bottomRow.className = 'bottom-row';

      const leftMeta = document.createElement('div');
      leftMeta.className = 'left-meta';
      const timeText = document.createElement('span');
      timeText.textContent = '0:00 / 0:00';
      const hdPill = document.createElement('span');
      hdPill.className = 'hd-pill';
      hdPill.textContent = '1080p';
      leftMeta.append(timeText, hdPill);

      const rightMeta = document.createElement('div');
      rightMeta.className = 'right-meta';

      const volGroup = document.createElement('div');
      volGroup.className = 'vol-group';
      const muteBtn = document.createElement('button');
      muteBtn.className = 'icon-btn';
      muteBtn.title = 'Ativar / Desativar som';
      const volOnIcon = makeSvg(16, 16, '0 0 24 24', [
        { d: 'M11 5L6 9H2v6h4l5 4V5z', fill: '#fff' },
        { d: 'M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }
      ]);
      const volOffIcon = makeSvg(16, 16, '0 0 24 24', [
        { d: 'M11 5L6 9H2v6h4l5 4V5z', fill: '#fff' },
        { d: 'M23 9l-6 6M17 9l6 6', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }
      ]);
      muteBtn.appendChild(volOnIcon);

      const volSlider = document.createElement('input');
      volSlider.type = 'range';
      volSlider.min = '0';
      volSlider.max = '1';
      volSlider.step = '0.05';
      volSlider.value = '1';
      volSlider.className = 'vol-slider';
      volGroup.append(muteBtn, volSlider);

      const ccBtn = document.createElement('button');
      ccBtn.className = 'icon-btn';
      ccBtn.title = 'Legendas';
      ccBtn.appendChild(makeSvg(16, 16, '0 0 24 24', [
        { tag: 'rect', x: '3', y: '5', width: '18', height: '14', rx: '2', stroke: '#fff', 'stroke-width': 2 },
        { d: 'M10 10.5a2 2 0 1 0 0 3M16 10.5a2 2 0 1 0 0 3', stroke: '#fff', 'stroke-width': 1.8, 'stroke-linecap': 'round' }
      ]));

      rightMeta.append(volGroup, ccBtn);
      bottomRow.append(leftMeta, rightMeta);
      bottomBar.append(timelineWrap, bottomRow);

      hud.append(topBar, centerControls, bottomBar);
      shadow.appendChild(hud);

      const getVideo = () => document.querySelector('video[data-grace-pip-active="1"]') || document.querySelector('video');
      const fmtTime = (sec) => {
        if (!Number.isFinite(sec) || sec < 0) return '0:00';
        const s = Math.floor(sec);
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const r = s % 60;
        const pad = (n) => String(n).padStart(2, '0');
        return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
      };

      let hideTimer = null;
      const showHud = () => {
        hud.classList.add('visible');
        clearTimeout(hideTimer);
        const v = getVideo();
        if (v && !v.paused) {
          hideTimer = setTimeout(() => hud.classList.remove('visible'), 2200);
        }
      };

      document.addEventListener('mousemove', showHud, { passive: true });
      document.addEventListener('mouseenter', showHud, { passive: true });
      document.addEventListener('mouseleave', () => {
        const v = getVideo();
        if (v && !v.paused) hud.classList.remove('visible');
      }, { passive: true });

      // Drag window from top bar
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      topBar.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) return;
        dragging = true;
        lastX = e.screenX;
        lastY = e.screenY;
      });
      window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const dx = e.screenX - lastX;
        const dy = e.screenY - lastY;
        if (dx !== 0 || dy !== 0) {
          lastX = e.screenX;
          lastY = e.screenY;
          console.debug('__GRACE_PIP_CMD__:move:' + dx + ':' + dy);
        }
      });
      window.addEventListener('mouseup', () => { dragging = false; });

      minBtn.addEventListener('click', (e) => { e.stopPropagation(); console.debug('__GRACE_PIP_CMD__:minimize'); });
      backBtn.addEventListener('click', (e) => { e.stopPropagation(); console.debug('__GRACE_PIP_CMD__:return'); });
      closeBtn.addEventListener('click', (e) => { e.stopPropagation(); console.debug('__GRACE_PIP_CMD__:close'); });

      const togglePlay = () => {
        const v = getVideo();
        if (!v) return;
        if (v.paused) v.play().catch(() => {});
        else v.pause();
        showHud();
      };

      playBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePlay(); });
      clickSurface.addEventListener('click', (e) => { e.stopPropagation(); togglePlay(); });
      back10Btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const v = getVideo();
        if (v) v.currentTime = Math.max(0, (v.currentTime || 0) - 10);
        showHud();
      });
      fwd10Btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const v = getVideo();
        if (v) v.currentTime = Math.min(v.duration || Infinity, (v.currentTime || 0) + 10);
        showHud();
      });

      const seekFromEvent = (e) => {
        const v = getVideo();
        if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
        const rect = timelineWrap.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        v.currentTime = ratio * v.duration;
      };
      let scrubbing = false;
      timelineWrap.addEventListener('mousedown', (e) => { e.stopPropagation(); scrubbing = true; seekFromEvent(e); });
      window.addEventListener('mousemove', (e) => { if (scrubbing) seekFromEvent(e); });
      window.addEventListener('mouseup', () => { scrubbing = false; });

      muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const v = getVideo();
        if (!v) return;
        v.muted = !v.muted;
        if (!v.muted && v.volume === 0) v.volume = 0.8;
      });
      volSlider.addEventListener('input', (e) => {
        e.stopPropagation();
        const v = getVideo();
        if (!v) return;
        v.volume = parseFloat(volSlider.value);
        v.muted = v.volume === 0;
      });
      ccBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const ytSub = document.querySelector('.ytp-subtitles-button');
        if (ytSub) ytSub.click();
      });

      setInterval(() => {
        const v = getVideo();
        if (!v) return;
        playBtn.replaceChildren(v.paused ? playIcon : pauseIcon);
        muteBtn.replaceChildren((v.muted || v.volume === 0) ? volOffIcon : volOnIcon);
        if (!v.muted) volSlider.value = String(v.volume);
        const cur = v.currentTime || 0;
        const dur = v.duration || 0;
        timeText.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
        const pct = dur > 0 ? Math.max(0, Math.min(100, (cur / dur) * 100)) : 0;
        timelineFill.style.width = pct + '%';
        timelineThumb.style.left = pct + '%';
      }, 200);

      showHud();
    })();`;

    targetView.webContents.executeJavaScript(hudScript).catch(() => {});
  }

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
    const bounds = {
      x: 0,
      y: 0,
      width: Math.max(240, cw),
      height: Math.max(135, ch)
    };
    pipView._lastBounds = bounds;
    try {
      if (typeof pipView.setAutoResize === 'function') {
        pipView.setAutoResize({ width: false, height: false, horizontal: false, vertical: false });
      }
      pipView.setBounds(bounds);
    setupGraceBraveHud(pipView);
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
      z-index: 2147483640 !important;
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
