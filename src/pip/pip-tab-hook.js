const { ipcRenderer } = require('electron');

function initGracePipHook() {
  if (window.__gracePipHookInstalled) return;
  window.__gracePipHookInstalled = true;

  let activeVideo = null;
  let peer = null;
  let pendingCandidates = [];
  let cleanupListeners = null;
  let lastStateSentAt = 0;

  function cleanupSession() {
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

  async function startWebRtcStream(video) {
    if (peer) {
      try { peer.close(); } catch (_) {}
      peer = null;
    }
    pendingCandidates = [];

    const stream = typeof video.captureStream === 'function'
      ? video.captureStream(24)
      : video.mozCaptureStream(24);

    const videoTracks = stream.getVideoTracks();
    if (!videoTracks.length) {
      throw new Error('Nenhuma faixa de video disponivel');
    }

    const track = videoTracks[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        await track.applyConstraints({
          width: { max: 854 },
          height: { max: 480 },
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
            params.encodings[0].maxBitrate = 950000;
            params.encodings[0].maxFramerate = 24;
            sender.setParameters(params).catch(() => {});
          }
        } catch (_) {}
      }
    });

    peer.onicecandidate = (e) => {
      if (e.candidate) {
        ipcRenderer.send('grace-pip:rtc-to-pip', {
          type: 'candidate',
          candidate: e.candidate.toJSON()
        });
      }
    };

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    ipcRenderer.send('grace-pip:rtc-to-pip', {
      type: 'offer',
      sdp: peer.localDescription.toJSON()
    });
  }

  function bindVideoEvents(video) {
    const pushState = (evt) => {
      if (!activeVideo) return;
      const now = Date.now();
      const evtType = evt && evt.type ? evt.type : 'manual';
      if (evtType === 'timeupdate' && (now - lastStateSentAt) < 250) return;
      lastStateSentAt = now;

      ipcRenderer.send('grace-pip:state', {
        title: document.title || 'Grace Picture-in-Picture',
        currentTime: activeVideo.currentTime || 0,
        duration: activeVideo.duration || 0,
        paused: activeVideo.paused,
        muted: activeVideo.muted,
        playbackRate: activeVideo.playbackRate || 1
      });
    };

    const events = ['timeupdate', 'play', 'pause', 'loadedmetadata', 'seeked', 'ratechange', 'volumechange'];
    events.forEach((evt) => video.addEventListener(evt, pushState));
    pushState();

    return () => {
      events.forEach((evt) => video.removeEventListener(evt, pushState));
    };
  }

  const nativeRequestPiP = HTMLVideoElement.prototype.requestPictureInPicture;

  HTMLVideoElement.prototype.requestPictureInPicture = async function (...args) {
    try {
      cleanupSession();
      activeVideo = this;

      ipcRenderer.send('grace-pip:open', {
        title: document.title || 'Grace Picture-in-Picture',
        currentTime: this.currentTime || 0,
        duration: this.duration || 0,
        paused: this.paused,
        muted: this.muted,
        playbackRate: this.playbackRate || 1
      });

      cleanupListeners = bindVideoEvents(this);
      await startWebRtcStream(this);
      return {};
    } catch (err) {
      cleanupSession();
      if (typeof nativeRequestPiP === 'function') {
        return nativeRequestPiP.apply(this, args);
      }
      throw err;
    }
  };

  ipcRenderer.on('grace-pip:rtc-from-pip', async (_event, signal) => {
    if (!peer || !signal) return;
    try {
      if (signal.type === 'answer' && signal.sdp) {
        await peer.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        for (const cand of pendingCandidates) {
          await peer.addIceCandidate(new RTCIceCandidate(cand));
        }
        pendingCandidates = [];
      } else if (signal.type === 'candidate' && signal.candidate) {
        if (peer.remoteDescription) {
          await peer.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } else {
          pendingCandidates.push(signal.candidate);
        }
      } else if (signal.type === 'ready' && activeVideo) {
        await startWebRtcStream(activeVideo);
      }
    } catch (_) {}
  });

  ipcRenderer.on('grace-pip:command', (_event, payload) => {
    if (!payload) return;
    if (payload.action === 'cleanup') {
      cleanupSession();
      return;
    }
    if (!activeVideo) return;

    if (payload.action === 'seek' && Number.isFinite(payload.value)) {
      activeVideo.currentTime = Math.max(0, Math.min(payload.value, activeVideo.duration || payload.value));
    } else if (payload.action === 'toggle-play') {
      if (activeVideo.paused) {
        activeVideo.play().catch(() => {});
      } else {
        activeVideo.pause();
      }
    } else if (payload.action === 'skip' && Number.isFinite(payload.value)) {
      const target = (activeVideo.currentTime || 0) + payload.value;
      activeVideo.currentTime = Math.max(0, Math.min(target, activeVideo.duration || target));
    } else if (payload.action === 'toggle-mute') {
      activeVideo.muted = !activeVideo.muted;
    } else if (payload.action === 'set-rate' && Number.isFinite(payload.value) && payload.value > 0) {
      activeVideo.playbackRate = payload.value;
    }
  });
}

module.exports = { initGracePipHook };
