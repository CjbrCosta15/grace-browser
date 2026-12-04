(function () {
  var STYLE_ID = "grace-pip-isolation-style";
  var HOST_ID = "grace-pip-hud-host";

  function cleanupGracePip() {
    try {
      var st = document.getElementById(STYLE_ID);
      if (st) st.remove();
      var host = document.getElementById(HOST_ID);
      if (host) host.remove();
      if (window.__grace1080Timer) {
        clearInterval(window.__grace1080Timer);
        window.__grace1080Timer = null;
      }
      if (window.__graceHudLoop) {
        clearInterval(window.__graceHudLoop);
        window.__graceHudLoop = null;
      }
      document.querySelectorAll("video").forEach(function (v) {
        v.removeAttribute("data-grace-pip-active");
        v.style.removeProperty("position");
        v.style.removeProperty("inset");
        v.style.removeProperty("width");
        v.style.removeProperty("height");
        v.style.removeProperty("z-index");
        v.style.removeProperty("object-fit");
      });
      window.dispatchEvent(new Event("resize"));
    } catch (_) {}
  }

  window.__graceCleanupPip = cleanupGracePip;

  if (window.innerWidth > 960) {
    cleanupGracePip();
    return;
  }

  try {
    document.addEventListener("enterpictureinpicture", function (e) {
      try { e.preventDefault(); } catch (_) {}
      if (document.pictureInPictureElement && document.exitPictureInPicture) {
        document.exitPictureInPicture().catch(function () {});
      }
    }, true);
    if (window.HTMLVideoElement && HTMLVideoElement.prototype) {
      HTMLVideoElement.prototype.requestPictureInPicture = function () {
        return Promise.reject(new DOMException("Duplicate native PiP blocked", "NotAllowedError"));
      };
    }
  } catch (_) {}

  var isoStyle = document.getElementById(STYLE_ID);
  if (!isoStyle) {
    isoStyle = document.createElement("style");
    isoStyle.id = STYLE_ID;
    (document.head || document.documentElement).appendChild(isoStyle);
  }
  isoStyle.textContent = [
    "html, body { background: #000000 !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; }",
    "body * { visibility: hidden !important; }",
    "video[data-grace-pip-active=\"1\"], #grace-pip-hud-host, #grace-pip-hud-host * { visibility: visible !important; }",
    "video[data-grace-pip-active=\"1\"] { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; margin: 0 !important; padding: 0 !important; transform: none !important; object-fit: cover !important; background: #000000 !important; z-index: 2147483640 !important; display: block !important; opacity: 1 !important; }"
  ].join("\n");

  var videos = Array.prototype.slice.call(document.querySelectorAll("video"));
  if (videos.length > 0) {
    videos.sort(function (a, b) {
      return (b.videoWidth * b.videoHeight) - (a.videoWidth * a.videoHeight);
    });
    videos[0].setAttribute("data-grace-pip-active", "1");
    videos[0].controls = false;
  }

  function force1080p() {
    try {
      var mp = document.getElementById("movie_player");
      if (mp && typeof mp.getAvailableQualityLevels === "function") {
        var levels = mp.getAvailableQualityLevels() || [];
        var target = levels.indexOf("hd1080") !== -1 ? "hd1080" : (levels[0] || "hd1080");
        if (typeof mp.setPlaybackQualityRange === "function") {
          mp.setPlaybackQualityRange(target, target);
        }
        if (typeof mp.setPlaybackQuality === "function") {
          mp.setPlaybackQuality(target);
        }
      }
    } catch (_) {}
  }

  force1080p();
  if (!window.__grace1080Timer) {
    window.__grace1080Timer = setInterval(force1080p, 2500);
  }

  if (document.getElementById(HOST_ID)) return;

  var host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;";
  (document.documentElement || document.body).appendChild(host);

  var shadow = host.attachShadow({ mode: "open" });

  var style = document.createElement("style");
  style.textContent = [
    "* { box-sizing: border-box; user-select: none; }",
    ".hud { position: fixed; inset: 0; display: flex; flex-direction: column; justify-content: space-between; opacity: 0; transition: opacity 0.16s ease; pointer-events: none; }",
    ".hud.visible { opacity: 1; }",
    ".top-bar { pointer-events: auto; display: flex; align-items: center; justify-content: space-between; padding: 7px 10px; background: linear-gradient(180deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0) 100%); cursor: grab; }",
    ".top-bar:active { cursor: grabbing; }",
    ".site-info { display: flex; align-items: center; gap: 6px; color: #f4f4f6; font-size: 12px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".yt-badge { width: 16px; height: 12px; border-radius: 3px; background: #ff0033; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }",
    ".top-actions { display: flex; align-items: center; gap: 3px; }",
    ".icon-btn { pointer-events: auto; border: none; background: transparent; color: #ffffff; width: 28px; height: 28px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.14s ease, transform 0.1s ease; }",
    ".icon-btn:hover { background: rgba(255,255,255,0.2); }",
    ".icon-btn:active { transform: scale(0.94); }",
    ".center-controls { pointer-events: none; display: flex; align-items: center; justify-content: center; gap: 18px; }",
    ".circle-btn { pointer-events: auto; border: 1px solid rgba(255,255,255,0.18); background: rgba(18,18,22,0.74); backdrop-filter: blur(6px); color: #ffffff; width: 38px; height: 38px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.15s ease, transform 0.12s ease; }",
    ".circle-btn:hover { background: rgba(34,34,42,0.92); transform: scale(1.06); }",
    ".circle-btn.play-main { width: 48px; height: 48px; }",
    ".bottom-bar { pointer-events: auto; padding: 14px 12px 9px 12px; background: linear-gradient(0deg, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0) 100%); display: flex; flex-direction: column; gap: 6px; }",
    ".timeline-wrap { position: relative; width: 100%; height: 14px; display: flex; align-items: center; cursor: pointer; }",
    ".timeline-track { position: relative; width: 100%; height: 3px; background: rgba(255,255,255,0.28); border-radius: 99px; transition: height 0.12s ease; }",
    ".timeline-wrap:hover .timeline-track { height: 5px; }",
    ".timeline-fill { position: absolute; left: 0; top: 0; bottom: 0; width: 0%; background: #ffffff; border-radius: 99px; }",
    ".timeline-thumb { position: absolute; top: 50%; left: 0%; width: 11px; height: 11px; border-radius: 50%; background: #ffffff; transform: translate(-50%, -50%); box-shadow: 0 0 6px rgba(0,0,0,0.6); }",
    ".bottom-row { display: flex; align-items: center; justify-content: space-between; color: #f4f4f6; font-size: 11.5px; font-variant-numeric: tabular-nums; }",
    ".left-meta, .right-meta { display: flex; align-items: center; gap: 6px; }",
    ".hd-pill { font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; background: rgba(255,255,255,0.16); color: #ffffff; letter-spacing: 0.3px; }",
    ".vol-group { display: flex; align-items: center; gap: 4px; }",
    ".vol-slider { width: 0px; opacity: 0; transition: width 0.16s ease, opacity 0.16s ease; accent-color: #ffffff; cursor: pointer; }",
    ".vol-group:hover .vol-slider { width: 58px; opacity: 1; }",
    ".click-surface { position: fixed; inset: 38px 0 54px 0; pointer-events: auto; z-index: -1; }"
  ].join("\n");
  shadow.appendChild(style);

  var svgNS = "http://www.w3.org/2000/svg";
  function makeSvg(w, h, viewBox, paths) {
    var s = document.createElementNS(svgNS, "svg");
    s.setAttribute("width", String(w));
    s.setAttribute("height", String(h));
    s.setAttribute("viewBox", viewBox);
    s.setAttribute("fill", "none");
    paths.forEach(function (p) {
      var el = document.createElementNS(svgNS, p.tag || "path");
      Object.keys(p).forEach(function (k) {
        if (k !== "tag" && k !== "text") el.setAttribute(k, String(p[k]));
      });
      if (p.text) el.textContent = p.text;
      s.appendChild(el);
    });
    return s;
  }

  var hud = document.createElement("div");
  hud.className = "hud visible";

  var clickSurface = document.createElement("div");
  clickSurface.className = "click-surface";
  hud.appendChild(clickSurface);

  var topBar = document.createElement("div");
  topBar.className = "top-bar";

  var siteInfo = document.createElement("div");
  siteInfo.className = "site-info";
  var ytBadge = document.createElement("span");
  ytBadge.className = "yt-badge";
  ytBadge.appendChild(makeSvg(8, 8, "0 0 24 24", [{ d: "M8 5v14l11-7z", fill: "#fff" }]));
  var domainLabel = document.createElement("span");
  domainLabel.textContent = location.hostname.replace(/^www\./, "") || "youtube.com";
  siteInfo.append(ytBadge, domainLabel);

  var topActions = document.createElement("div");
  topActions.className = "top-actions";

  var minBtn = document.createElement("button");
  minBtn.className = "icon-btn";
  minBtn.title = "Minimizar";
  minBtn.appendChild(makeSvg(15, 15, "0 0 24 24", [{ d: "M5 18h14", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round" }]));

  var backBtn = document.createElement("button");
  backBtn.className = "icon-btn";
  backBtn.title = "Voltar a guia";
  backBtn.appendChild(makeSvg(15, 15, "0 0 24 24", [
    { d: "M14 4h6v6", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" },
    { d: "M20 4L11 13", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round" },
    { d: "M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round" }
  ]));

  var closeBtn = document.createElement("button");
  closeBtn.className = "icon-btn";
  closeBtn.title = "Fechar";
  closeBtn.appendChild(makeSvg(15, 15, "0 0 24 24", [
    { d: "M6 6l12 12M18 6L6 18", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round" }
  ]));

  topActions.append(minBtn, backBtn, closeBtn);
  topBar.append(siteInfo, topActions);

  var centerControls = document.createElement("div");
  centerControls.className = "center-controls";

  var back10Btn = document.createElement("button");
  back10Btn.className = "circle-btn";
  back10Btn.title = "Voltar 10s";
  back10Btn.appendChild(makeSvg(20, 20, "0 0 24 24", [
    { d: "M12 5V2L7 6l5 4V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z", fill: "#fff" },
    { tag: "text", x: "12", y: "15.5", "text-anchor": "middle", fill: "#fff", "font-size": "6.5", "font-weight": "700", text: "10" }
  ]));

  var playBtn = document.createElement("button");
  playBtn.className = "circle-btn play-main";
  playBtn.title = "Reproduzir / Pausar";
  var pauseIcon = makeSvg(22, 22, "0 0 24 24", [
    { tag: "rect", x: "6", y: "5", width: "4", height: "14", rx: "1", fill: "#fff" },
    { tag: "rect", x: "14", y: "5", width: "4", height: "14", rx: "1", fill: "#fff" }
  ]);
  var playIcon = makeSvg(22, 22, "0 0 24 24", [
    { d: "M8 5v14l11-7z", fill: "#fff" }
  ]);
  playBtn.appendChild(pauseIcon);

  var fwd10Btn = document.createElement("button");
  fwd10Btn.className = "circle-btn";
  fwd10Btn.title = "Avancar 10s";
  fwd10Btn.appendChild(makeSvg(20, 20, "0 0 24 24", [
    { d: "M12 5V2l5 4-5 4V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z", fill: "#fff" },
    { tag: "text", x: "12", y: "15.5", "text-anchor": "middle", fill: "#fff", "font-size": "6.5", "font-weight": "700", text: "10" }
  ]));

  centerControls.append(back10Btn, playBtn, fwd10Btn);

  var bottomBar = document.createElement("div");
  bottomBar.className = "bottom-bar";

  var timelineWrap = document.createElement("div");
  timelineWrap.className = "timeline-wrap";
  var timelineTrack = document.createElement("div");
  timelineTrack.className = "timeline-track";
  var timelineFill = document.createElement("div");
  timelineFill.className = "timeline-fill";
  var timelineThumb = document.createElement("div");
  timelineThumb.className = "timeline-thumb";
  timelineTrack.append(timelineFill, timelineThumb);
  timelineWrap.appendChild(timelineTrack);

  var bottomRow = document.createElement("div");
  bottomRow.className = "bottom-row";

  var leftMeta = document.createElement("div");
  leftMeta.className = "left-meta";
  var timeText = document.createElement("span");
  timeText.textContent = "0:00 / 0:00";
  var hdPill = document.createElement("span");
  hdPill.className = "hd-pill";
  hdPill.textContent = "1080p";
  leftMeta.append(timeText, hdPill);

  var rightMeta = document.createElement("div");
  rightMeta.className = "right-meta";

  var volGroup = document.createElement("div");
  volGroup.className = "vol-group";
  var muteBtn = document.createElement("button");
  muteBtn.className = "icon-btn";
  muteBtn.title = "Ativar / Desativar som";
  var volOnIcon = makeSvg(16, 16, "0 0 24 24", [
    { d: "M11 5L6 9H2v6h4l5 4V5z", fill: "#fff" },
    { d: "M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round" }
  ]);
  var volOffIcon = makeSvg(16, 16, "0 0 24 24", [
    { d: "M11 5L6 9H2v6h4l5 4V5z", fill: "#fff" },
    { d: "M23 9l-6 6M17 9l6 6", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round" }
  ]);
  muteBtn.appendChild(volOnIcon);

  var volSlider = document.createElement("input");
  volSlider.type = "range";
  volSlider.min = "0";
  volSlider.max = "1";
  volSlider.step = "0.05";
  volSlider.value = "1";
  volSlider.className = "vol-slider";
  volGroup.append(muteBtn, volSlider);

  var ccBtn = document.createElement("button");
  ccBtn.className = "icon-btn";
  ccBtn.title = "Legendas";
  ccBtn.appendChild(makeSvg(16, 16, "0 0 24 24", [
    { tag: "rect", x: "3", y: "5", width: "18", height: "14", rx: "2", stroke: "#fff", "stroke-width": 2 },
    { d: "M10 10.5a2 2 0 1 0 0 3M16 10.5a2 2 0 1 0 0 3", stroke: "#fff", "stroke-width": 1.8, "stroke-linecap": "round" }
  ]));

  rightMeta.append(volGroup, ccBtn);
  bottomRow.append(leftMeta, rightMeta);
  bottomBar.append(timelineWrap, bottomRow);

  hud.append(topBar, centerControls, bottomBar);
  shadow.appendChild(hud);

  function getVideo() {
    return document.querySelector("video[data-grace-pip-active='1']") || document.querySelector("video");
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    var s = Math.floor(sec);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var r = s % 60;
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return h > 0 ? (h + ":" + pad(m) + ":" + pad(r)) : (m + ":" + pad(r));
  }

  var hideTimer = null;
  function showHud() {
    hud.classList.add("visible");
    clearTimeout(hideTimer);
    var v = getVideo();
    if (v && !v.paused) {
      hideTimer = setTimeout(function () { hud.classList.remove("visible"); }, 2200);
    }
  }

  document.addEventListener("mousemove", showHud, { passive: true });
  document.addEventListener("mouseenter", showHud, { passive: true });
  document.addEventListener("mouseleave", function () {
    var v = getVideo();
    if (v && !v.paused) hud.classList.remove("visible");
  }, { passive: true });

  var dragging = false;
  var lastX = 0;
  var lastY = 0;
  topBar.addEventListener("mousedown", function (e) {
    if (e.target.closest("button")) return;
    dragging = true;
    lastX = e.screenX;
    lastY = e.screenY;
  });
  window.addEventListener("mousemove", function (e) {
    if (!dragging) return;
    var dx = e.screenX - lastX;
    var dy = e.screenY - lastY;
    if (dx !== 0 || dy !== 0) {
      lastX = e.screenX;
      lastY = e.screenY;
      console.debug("__GRACE_PIP_CMD__:move:" + dx + ":" + dy);
    }
  });
  window.addEventListener("mouseup", function () { dragging = false; });

  minBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    console.debug("__GRACE_PIP_CMD__:minimize");
  });
  backBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    cleanupGracePip();
    console.debug("__GRACE_PIP_CMD__:return");
  });
  closeBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    cleanupGracePip();
    console.debug("__GRACE_PIP_CMD__:close");
  });

  function togglePlay() {
    var v = getVideo();
    if (!v) return;
    if (v.paused) v.play().catch(function () {});
    else v.pause();
    showHud();
  }

  playBtn.addEventListener("click", function (e) { e.stopPropagation(); togglePlay(); });
  clickSurface.addEventListener("click", function (e) { e.stopPropagation(); togglePlay(); });
  back10Btn.addEventListener("click", function (e) {
    e.stopPropagation();
    var v = getVideo();
    if (v) v.currentTime = Math.max(0, (v.currentTime || 0) - 10);
    showHud();
  });
  fwd10Btn.addEventListener("click", function (e) {
    e.stopPropagation();
    var v = getVideo();
    if (v) v.currentTime = Math.min(v.duration || Infinity, (v.currentTime || 0) + 10);
    showHud();
  });

  function seekFromEvent(e) {
    var v = getVideo();
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    var rect = timelineWrap.getBoundingClientRect();
    var ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    v.currentTime = ratio * v.duration;
  }
  var scrubbing = false;
  timelineWrap.addEventListener("mousedown", function (e) { e.stopPropagation(); scrubbing = true; seekFromEvent(e); });
  window.addEventListener("mousemove", function (e) { if (scrubbing) seekFromEvent(e); });
  window.addEventListener("mouseup", function () { scrubbing = false; });

  muteBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    var v = getVideo();
    if (!v) return;
    v.muted = !v.muted;
    if (!v.muted && v.volume === 0) v.volume = 0.8;
  });
  volSlider.addEventListener("input", function (e) {
    e.stopPropagation();
    var v = getVideo();
    if (!v) return;
    v.volume = parseFloat(volSlider.value);
    v.muted = v.volume === 0;
  });
  ccBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    var ytSub = document.querySelector(".ytp-subtitles-button");
    if (ytSub) ytSub.click();
  });

  window.__graceHudLoop = setInterval(function () {
    if (window.innerWidth > 960) {
      cleanupGracePip();
      return;
    }
    var v = getVideo();
    if (!v) return;
    playBtn.replaceChildren(v.paused ? playIcon : pauseIcon);
    muteBtn.replaceChildren((v.muted || v.volume === 0) ? volOffIcon : volOnIcon);
    if (!v.muted) volSlider.value = String(v.volume);
    var cur = v.currentTime || 0;
    var dur = v.duration || 0;
    timeText.textContent = fmtTime(cur) + " / " + fmtTime(dur);
    var pct = dur > 0 ? Math.max(0, Math.min(100, (cur / dur) * 100)) : 0;
    timelineFill.style.width = pct + "%";
    timelineThumb.style.left = pct + "%";
  }, 200);

  showHud();
})();