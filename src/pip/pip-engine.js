const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, webContents, screen } = require("electron");

const HUD_PATH = path.join(__dirname, "pip-hud.js");
const BRIDGE_PATH = path.join(__dirname, "pip-bridge.js");

let activePipWindow = null;
let activeSourceWc = null;

function getPipWindowOptions() {
  const wa = screen.getPrimaryDisplay().workArea;
  const winW = 480;
  const winH = 270;
  const winX = Math.max(wa.x + 16, wa.x + wa.width - winW - 24);
  const winY = Math.max(wa.y + 16, wa.y + wa.height - winH - 24);
  return {
    action: "allow",
    overrideBrowserWindowOptions: {
      x: winX,
      y: winY,
      width: winW,
      height: winH,
      minWidth: 320,
      minHeight: 180,
      useContentSize: true,
      frame: false,
      transparent: false,
      alwaysOnTop: true,
      skipTaskbar: false,
      resizable: true,
      maximizable: false,
      fullscreenable: false,
      backgroundColor: "#000000",
      title: "Grace PiP"
    }
  };
}

function isGracePipRequest(details) {
  if (!details) return false;
  if (details.frameName === "GracePiPWindow") return true;
  if (typeof details.url === "string" && details.url.indexOf("grace-pip") !== -1) return true;
  return false;
}

function bindSourceCommands(wc, getMainWindow, onReturnToTab) {
  if (!wc || wc.isDestroyed() || wc.__graceCmdBound) return;
  wc.__graceCmdBound = true;
  wc.on("console-message", function () {
    const args = Array.prototype.slice.call(arguments);
    const msg = (typeof args[0] === "object" && args[0] !== null && "message" in args[0]) ? args[0].message : args[2];
    if (typeof msg !== "string" || msg.indexOf("__GRACE_PIP_CMD__:") !== 0) return;
    const parts = msg.slice("__GRACE_PIP_CMD__:".length).split(":");
    const cmd = parts[0];
    if (cmd === "minimize") {
      if (activePipWindow && !activePipWindow.isDestroyed()) activePipWindow.minimize();
    } else if (cmd === "close") {
      if (activePipWindow && !activePipWindow.isDestroyed()) activePipWindow.close();
    } else if (cmd === "return") {
      if (activePipWindow && !activePipWindow.isDestroyed()) activePipWindow.close();
      const mainWin = typeof getMainWindow === "function" ? getMainWindow() : null;
      if (mainWin && !mainWin.isDestroyed()) {
        if (mainWin.isMinimized()) mainWin.restore();
        mainWin.show();
        mainWin.focus();
      }
      if (typeof onReturnToTab === "function" && !wc.isDestroyed()) {
        try { onReturnToTab(wc); } catch (_) {}
      }
      if (!wc.isDestroyed()) {
        try { wc.focus(); } catch (_) {}
      }
    } else if (cmd === "move") {
      if (activePipWindow && !activePipWindow.isDestroyed()) {
        const dx = parseInt(parts[1] || "0", 10);
        const dy = parseInt(parts[2] || "0", 10);
        if (!Number.isNaN(dx) && !Number.isNaN(dy)) {
          const pos = activePipWindow.getPosition();
          activePipWindow.setPosition(pos[0] + dx, pos[1] + dy);
        }
      }
    }
  });
}

function injectHudIntoChild(childWin) {
  if (!childWin || childWin.isDestroyed() || !childWin.webContents || childWin.webContents.isDestroyed()) return;
  try {
    const hudCode = fs.readFileSync(HUD_PATH, "utf8");
    childWin.webContents.executeJavaScript(hudCode, true).catch(function () {});
  } catch (_) {}
}

function setupChildPipWindow(childWin, sourceWc) {
  if (!childWin || childWin.isDestroyed()) return;
  activePipWindow = childWin;
  activeSourceWc = sourceWc;
  if (typeof global.__graceOnPipOpened === "function") {
    try { global.__graceOnPipOpened(sourceWc); } catch (_) {}
  }
  try {
    childWin.setMenuBarVisibility(false);
    childWin.setMaximizable(false);
    childWin.setAlwaysOnTop(true, "floating");
    childWin.setAspectRatio(16 / 9);
    if (childWin.webContents && !childWin.webContents.isDestroyed()) {
      childWin.webContents.setBackgroundThrottling(false);
      if (typeof childWin.webContents.setFrameRate === "function") childWin.webContents.setFrameRate(60);
    }
  } catch (_) {}

  const hoverInterval = setInterval(function () {
    if (!childWin || childWin.isDestroyed()) {
      clearInterval(hoverInterval);
      return;
    }
    try {
      const pt = screen.getCursorScreenPoint();
      const b = childWin.getBounds();
      if (pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height) {
        if (childWin.webContents && !childWin.webContents.isDestroyed()) {
          childWin.webContents.executeJavaScript("if (window.__gracePipShowHud) window.__gracePipShowHud();").catch(function () {});
        }
      }
    } catch (_) {}
  }, 120);

  injectHudIntoChild(childWin);
  setTimeout(function () { injectHudIntoChild(childWin); }, 120);
  setTimeout(function () { injectHudIntoChild(childWin); }, 400);

  childWin.on("closed", function () {
    clearInterval(hoverInterval);
    if (activePipWindow === childWin) {
      activePipWindow = null;
    }
    if (sourceWc && !sourceWc.isDestroyed()) {
      sourceWc.executeJavaScript("if (window.__gracePipCleanup) window.__gracePipCleanup();").catch(function () {});
    }
    if (typeof global.__graceOnPipClosed === "function") {
      setTimeout(function () { global.__graceOnPipClosed(sourceWc); }, 60);
    }
  });
}

function attachOpenInterceptor(wc) {
  if (!wc || wc.isDestroyed()) return;
  if (!wc.__graceOpenHandlerPatched && typeof wc.setWindowOpenHandler === "function") {
    wc.__graceOpenHandlerPatched = true;
    const origSet = wc.setWindowOpenHandler.bind(wc);
    wc.setWindowOpenHandler = function (handler) {
      return origSet(function (details) {
        if (isGracePipRequest(details)) {
          return getPipWindowOptions();
        }
        return typeof handler === "function" ? handler(details) : { action: "allow" };
      });
    };
    wc.setWindowOpenHandler(function () { return { action: "allow" }; });
  }
  if (!wc.__graceChildListenerBound) {
    wc.__graceChildListenerBound = true;
    wc.on("did-create-window", function (childWin, details) {
      if (isGracePipRequest(details)) {
        setupChildPipWindow(childWin, wc);
      }
    });
  }
}

app.on("web-contents-created", function (_ev, wc) {
  attachOpenInterceptor(wc);
});

try {
  if (webContents && typeof webContents.getAllWebContents === "function") {
    webContents.getAllWebContents().forEach(attachOpenInterceptor);
  }
} catch (_) {}

async function launchStreamPip(targetView, getMainWindow, onReturnToTab) {
  if (!targetView || !targetView.webContents || targetView.webContents.isDestroyed()) {
    return { ok: false, reason: "no-view" };
  }
  const wc = targetView.webContents;
  attachOpenInterceptor(wc);
  bindSourceCommands(wc, getMainWindow, onReturnToTab);
  try { wc.setBackgroundThrottling(false); if (typeof wc.setFrameRate === "function") wc.setFrameRate(60); } catch (_) {}

  if (activeSourceWc && activeSourceWc !== wc && !activeSourceWc.isDestroyed()) {
    try {
      await activeSourceWc.executeJavaScript("if (window.__gracePipCleanup) window.__gracePipCleanup();");
    } catch (_) {}
  }

  const bridgeCode = fs.readFileSync(BRIDGE_PATH, "utf8");
  const invoke = bridgeCode + "\n;window.__startGraceStreamPip();";
  const res = await wc.executeJavaScript(invoke, true);
  return res || { ok: false, reason: "unknown" };
}

function closeStreamPip(focusTab, getMainWindow, onReturnToTab) {
  const wc = activeSourceWc;
  if (activePipWindow && !activePipWindow.isDestroyed()) {
    try { activePipWindow.close(); } catch (_) {}
  }
  activePipWindow = null;
  if (wc && !wc.isDestroyed()) {
    wc.executeJavaScript("if (window.__gracePipCleanup) window.__gracePipCleanup();").catch(function () {});
    if (focusTab) {
      const mainWin = typeof getMainWindow === "function" ? getMainWindow() : null;
      if (mainWin && !mainWin.isDestroyed()) {
        if (mainWin.isMinimized()) mainWin.restore();
        mainWin.show();
        mainWin.focus();
      }
      if (typeof onReturnToTab === "function") {
        try { onReturnToTab(wc); } catch (_) {}
      }
      try { wc.focus(); } catch (_) {}
    }
  }
}

function getSourceWebContentsId() {
  if (!activePipWindow || activePipWindow.isDestroyed()) return null;
  if (!activeSourceWc || activeSourceWc.isDestroyed()) return null;
  return activeSourceWc.id;
}

function isStreamPipOpenFor(wc) {
  if (!activePipWindow || activePipWindow.isDestroyed()) return false;
  if (!wc) return true;
  return activeSourceWc === wc;
}

module.exports = {
  launchStreamPip,
  closeStreamPip,
  isStreamPipOpenFor,
  getSourceWebContentsId,
  attachOpenInterceptor
};