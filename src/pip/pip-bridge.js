(function () {
  var OVERLAY_ID = "grace-player-pip-placeholder";

  function findPrimaryVideo() {
    var videos = Array.prototype.slice.call(document.querySelectorAll("video"));
    if (!videos.length) return null;
    videos.sort(function (a, b) {
      return (b.videoWidth * b.videoHeight) - (a.videoWidth * a.videoHeight);
    });
    return videos.find(function (v) { return !v.paused && v.readyState >= 2; }) || videos[0];
  }

  function force1080p() {
    try {
      var mp = document.getElementById("movie_player");
      if (mp && typeof mp.getAvailableQualityLevels === "function") {
        var levels = mp.getAvailableQualityLevels() || [];
        var target = levels.indexOf("hd1080") !== -1 ? "hd1080" : (levels[0] || "hd1080");
        if (typeof mp.setPlaybackQualityRange === "function") mp.setPlaybackQualityRange(target, target);
        if (typeof mp.setPlaybackQuality === "function") mp.setPlaybackQuality(target);
      }
    } catch (_) {}
  }

  function removePlayerPlaceholder() {
    var old = document.getElementById(OVERLAY_ID);
    if (old) old.remove();
    if (window.__gracePipBridgeTimer) {
      clearInterval(window.__gracePipBridgeTimer);
      window.__gracePipBridgeTimer = null;
    }
    if (window.__grace1080Timer) {
      clearInterval(window.__grace1080Timer);
      window.__grace1080Timer = null;
    }
  }

  window.__gracePipCleanup = function () {
    removePlayerPlaceholder();
    if (window.__gracePipChildWin && !window.__gracePipChildWin.closed) {
      try { window.__gracePipChildWin.close(); } catch (_) {}
    }
    window.__gracePipChildWin = null;
  };

  function showPlayerPlaceholder(video) {
    var container = document.getElementById("movie_player") || (video ? video.parentElement : null);
    if (!container) return;
    var cs = window.getComputedStyle(container);
    if (cs.position === "static") container.style.position = "relative";

    var box = document.getElementById(OVERLAY_ID);
    if (!box) {
      box = document.createElement("div");
      box.id = OVERLAY_ID;
      box.style.cssText = "position:absolute;inset:0;z-index:55;background:radial-gradient(circle at center, #141418 0%, #09090b 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font-family:'YouTube Sans',Roboto,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f4f4f5;";

      var svgNS = "http://www.w3.org/2000/svg";
      var badgeIcon = document.createElementNS(svgNS, "svg");
      badgeIcon.setAttribute("width", "36");
      badgeIcon.setAttribute("height", "36");
      badgeIcon.setAttribute("viewBox", "0 0 24 24");
      badgeIcon.setAttribute("fill", "none");
      badgeIcon.style.opacity = "0.85";
      var p1 = document.createElementNS(svgNS, "path");
      p1.setAttribute("d", "M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z");
      p1.setAttribute("fill", "#a1a1aa");
      badgeIcon.appendChild(p1);

      var titleEl = document.createElement("div");
      titleEl.textContent = "V\u00eddeo em reprodu\u00e7\u00e3o no modo Picture-in-Picture";
      titleEl.style.cssText = "font-size:17px;font-weight:500;color:#f4f4f5;letter-spacing:-0.2px;";

      var subEl = document.createElement("div");
      subEl.textContent = "Navegue normalmente pela p\u00e1gina enquanto o v\u00eddeo flutua na tela";
      subEl.style.cssText = "font-size:13px;font-weight:400;color:#a1a1aa;max-width:380px;line-height:1.4;margin-top:-6px;";

      var returnBtn = document.createElement("button");
      returnBtn.style.cssText = "margin-top:4px;display:inline-flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.08);color:#ffffff;padding:10px 20px;border-radius:999px;font-size:13px;font-weight:500;cursor:pointer;transition:background 0.16s ease, border-color 0.16s ease, transform 0.1s ease;";
      var retSvg = document.createElementNS(svgNS, "svg");
      retSvg.setAttribute("width", "15");
      retSvg.setAttribute("height", "15");
      retSvg.setAttribute("viewBox", "0 0 24 24");
      retSvg.setAttribute("fill", "none");
      var rp1 = document.createElementNS(svgNS, "path");
      rp1.setAttribute("d", "M14 4h6v6M20 4L11 13M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4");
      rp1.setAttribute("stroke", "#ffffff");
      rp1.setAttribute("stroke-width", "2");
      rp1.setAttribute("stroke-linecap", "round");
      rp1.setAttribute("stroke-linejoin", "round");
      retSvg.appendChild(rp1);
      var btnLabel = document.createElement("span");
      btnLabel.textContent = "Trazer v\u00eddeo de volta para esta guia";
      returnBtn.append(retSvg, btnLabel);

      returnBtn.onmouseenter = function () {
        returnBtn.style.background = "rgba(255,255,255,0.16)";
        returnBtn.style.borderColor = "rgba(255,255,255,0.28)";
      };
      returnBtn.onmouseleave = function () {
        returnBtn.style.background = "rgba(255,255,255,0.08)";
        returnBtn.style.borderColor = "rgba(255,255,255,0.16)";
      };
      returnBtn.onclick = function (e) {
        e.stopPropagation();
        window.__gracePipCleanup();
      };

      box.append(badgeIcon, titleEl, subEl, returnBtn);
      container.appendChild(box);
    } else if (box.parentElement !== container) {
      container.appendChild(box);
    }
  }

  window.__startGraceStreamPip = function () {
    var video = findPrimaryVideo();
    if (!video) return { ok: false, reason: "no-video" };

    force1080p();
    if (!window.__grace1080Timer) {
      window.__grace1080Timer = setInterval(force1080p, 2000);
    }

    var captureFn = video.captureStream || video.mozCaptureStream;
    if (typeof captureFn !== "function") {
      return { ok: false, reason: "no-capture-stream" };
    }

    var stream = null;
    try {
      stream = captureFn.call(video, 60);
    } catch (err) {
      return { ok: false, reason: "capture-blocked" };
    }

    if (window.__gracePipChildWin && !window.__gracePipChildWin.closed) {
      try { window.__gracePipChildWin.focus(); } catch (_) {}
      var existingPipVid = window.__gracePipChildWin.document.getElementById("grace-pip-video");
      if (existingPipVid) {
        existingPipVid.srcObject = stream;
        existingPipVid.play().catch(function () {});
      }
      showPlayerPlaceholder(video);
      return { ok: true, mode: "focused" };
    }

    var pipWin = window.open("about:blank#grace-pip", "GracePiPWindow", "width=480,height=270");
    if (!pipWin) {
      return { ok: false, reason: "popup-blocked" };
    }
    window.__gracePipChildWin = pipWin;

    var pDoc = pipWin.document;
    pDoc.title = "Grace PiP";
    if (pDoc.documentElement) {
      pDoc.documentElement.style.cssText = "margin:0;padding:0;background:#000;overflow:hidden;width:100vw;height:100vh;";
    }
    if (pDoc.body) {
      pDoc.body.style.cssText = "margin:0;padding:0;background:#000;overflow:hidden;width:100vw;height:100vh;";
      while (pDoc.body.firstChild) pDoc.body.removeChild(pDoc.body.firstChild);
    }

    var pipVideo = pDoc.createElement("video");
    pipVideo.id = "grace-pip-video";
    pipVideo.autoplay = true;
    pipVideo.playsInline = true;
    pipVideo.muted = true;
    pipVideo.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;background:#000;display:block;";
    pipVideo.srcObject = stream;
    (pDoc.body || pDoc.documentElement).appendChild(pipVideo);
    pipVideo.play().catch(function () {});

    var bridge = {
      getSourceVideo: findPrimaryVideo,
      domain: location.hostname.replace(/^www\./, "") || "youtube.com",
      onMove: function (dx, dy) {
        try { pipWin.moveBy(dx, dy); } catch (_) {}
        console.debug("__GRACE_PIP_CMD__:move:" + dx + ":" + dy);
      },
      onMinimize: function () {
        console.debug("__GRACE_PIP_CMD__:minimize");
      },
      onReturn: function () {
        window.__gracePipCleanup();
        console.debug("__GRACE_PIP_CMD__:return");
      },
      onClose: function () {
        window.__gracePipCleanup();
        console.debug("__GRACE_PIP_CMD__:close");
      },
      onToggleCaptions: function () {
        var subBtn = document.querySelector(".ytp-subtitles-button");
        if (subBtn) subBtn.click();
      }
    };
    pipWin.__graceBridge = bridge;
    if (typeof pipWin.__mountGracePipHud === "function") {
      pipWin.__mountGracePipHud(pDoc, bridge);
    }

    showPlayerPlaceholder(video);

    var lastSrc = video.currentSrc || video.src || "";
    if (window.__gracePipBridgeTimer) clearInterval(window.__gracePipBridgeTimer);
    window.__gracePipBridgeTimer = setInterval(function () {
      if (!pipWin || pipWin.closed) {
        removePlayerPlaceholder();
        window.__gracePipChildWin = null;
        return;
      }
      var curVid = findPrimaryVideo();
      if (!curVid) return;
      showPlayerPlaceholder(curVid);
      var curSrc = curVid.currentSrc || curVid.src || "";
      if (curSrc && curSrc !== lastSrc) {
        lastSrc = curSrc;
        force1080p();
        try {
          var nextStream = (curVid.captureStream || curVid.mozCaptureStream).call(curVid, 60);
          pipVideo.srcObject = nextStream;
          pipVideo.play().catch(function () {});
        } catch (_) {}
      }
    }, 500);

    pipWin.addEventListener("beforeunload", function () {
      removePlayerPlaceholder();
      window.__gracePipChildWin = null;
    });

    return { ok: true, mode: "entered" };
  };
})();