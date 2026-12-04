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
      box.style.cssText = "position:absolute;inset:0;z-index:55;background:#0a0a0c;display:flex;flex-direction:column;justify-content:space-between;padding:22px 26px;font-family:'YouTube Sans',Roboto,-apple-system,sans-serif;color:#e4e4e7;";

      var topLabel = document.createElement("div");
      topLabel.textContent = "V?deo no modo picture-in-picture";
      topLabel.style.cssText = "font-size:18px;font-weight:400;color:#b8b8be;letter-spacing:-0.1px;";

      var centerWrap = document.createElement("div");
      centerWrap.style.cssText = "align-self:center;margin:auto;";

      var returnBtn = document.createElement("button");
      returnBtn.textContent = "Trazer v?deo de volta para esta guia";
      returnBtn.style.cssText = "border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.08);color:#f4f4f5;padding:9px 18px;border-radius:999px;font-size:13px;font-weight:500;cursor:pointer;transition:background 0.15s ease;";
      returnBtn.onmouseenter = function () { returnBtn.style.background = "rgba(255,255,255,0.16)"; };
      returnBtn.onmouseleave = function () { returnBtn.style.background = "rgba(255,255,255,0.08)"; };
      returnBtn.onclick = function (e) {
        e.stopPropagation();
        window.__gracePipCleanup();
      };

      var spacer = document.createElement("div");
      centerWrap.appendChild(returnBtn);
      box.append(topLabel, centerWrap, spacer);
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
      stream = captureFn.call(video);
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
          var nextStream = (curVid.captureStream || curVid.mozCaptureStream).call(curVid);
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