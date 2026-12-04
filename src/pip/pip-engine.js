const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, screen } = require("electron");

const HUD_PATH = path.join(__dirname, "pip-hud.js");
const ISOLATION_CSS = [
  "html, body { background: #000000 !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; width: 100vw !important; height: 100vh !important; }",
  "html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }",
  "body > *:not(#grace-pip-hud-host) { visibility: hidden !important; pointer-events: none !important; }",
  "[data-grace-pip-ancestor=\"1\"] { transform: none !important; filter: none !important; perspective: none !important; contain: none !important; clip-path: none !important; overflow: visible !important; }",
  "video[data-grace-pip-active=\"1\"], video.html5-main-video, #grace-pip-hud-host, #grace-pip-hud-host * { visibility: visible !important; opacity: 1 !important; }",
  "video[data-grace-pip-active=\"1\"], video.html5-main-video { position: fixed !important; inset: 0 !important; left: 0 !important; top: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; max-height: none !important; margin: 0 !important; padding: 0 !important; transform: none !important; object-fit: cover !important; background: #000000 !important; z-index: 2147483640 !important; display: block !important; }"
].join("\n");

const activeCssKeys = new Map();
const trackedWindows = new WeakSet();

function isPipWindow(win) {
  if (!win || win.isDestroyed()) return false;
  try {
    const title = (win.getTitle() || "").toLowerCase();
    if (title.indexOf("pip") !== -1 || title.indexOf("picture") !== -1) return true;
    const b = win.getBounds();
    if (b.width > 0 && b.width <= 960 && b.height > 0 && b.height <= 620) return true;
  } catch (_) {}
  return false;
}

function getChildWebContents(win) {
  const list = [];
  if (!win || win.isDestroyed()) return list;
  try {
    if (win.contentView && Array.isArray(win.contentView.children)) {
      win.contentView.children.forEach(function (child) {
        if (child && child.webContents && !child.webContents.isDestroyed()) {
          list.push(child.webContents);
        }
      });
    }
  } catch (_) {}
  if (win.webContents && !win.webContents.isDestroyed()) {
    list.push(win.webContents);
  }
  return list;
}

async function restoreWebContents(wc) {
  if (!wc || wc.isDestroyed()) return;
  const key = activeCssKeys.get(wc.id);
  if (key) {
    activeCssKeys.delete(wc.id);
    try { await wc.removeInsertedCSS(key); } catch (_) {}
  }
  try {
    await wc.executeJavaScript("if (window.__graceCleanupPip) window.__graceCleanupPip();");
  } catch (_) {}
}

async function applyPipOverlay(wc, win) {
  if (!wc || wc.isDestroyed() || !win || win.isDestroyed()) return;
  const url = wc.getURL() || "";
  if (!/^https?:\/\//i.test(url)) return;

  try { wc.setBackgroundThrottling(false); } catch (_) {}

  if (!activeCssKeys.has(wc.id)) {
    try {
      const key = await wc.insertCSS(ISOLATION_CSS, { cssOrigin: "user" });
      activeCssKeys.set(wc.id, key);
    } catch (_) {}
  }

  if (!wc.__graceEngineBound) {
    wc.__graceEngineBound = true;
    wc.on("did-finish-load", function () {
      if (isPipWindow(win) && win.isVisible()) applyPipOverlay(wc, win);
    });
    wc.on("did-navigate-in-page", function () {
      if (isPipWindow(win) && win.isVisible()) applyPipOverlay(wc, win);
    });
    wc.on("console-message", function () {
      const args = Array.prototype.slice.call(arguments);
      const msg = (typeof args[0] === "object" && args[0] !== null && "message" in args[0]) ? args[0].message : args[2];
      if (typeof msg !== "string" || msg.indexOf("__GRACE_PIP_CMD__:") !== 0) return;
      const parts = msg.slice("__GRACE_PIP_CMD__:".length).split(":");
      const cmd = parts[0];
      const targetWin = BrowserWindow.fromWebContents(wc) || win;
      if (!targetWin || targetWin.isDestroyed()) return;
      if (cmd === "close" || cmd === "return") {
        restoreWebContents(wc).finally(function () {
          if (!targetWin.isDestroyed()) targetWin.close();
        });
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

  try {
    const hudCode = fs.readFileSync(HUD_PATH, "utf8");
    await wc.executeJavaScript(hudCode);
  } catch (_) {}
}

function fitPipViews(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const size = win.getContentSize();
    const cw = Math.max(240, size[0]);
    const ch = Math.max(135, size[1]);
    if (win.contentView && Array.isArray(win.contentView.children)) {
      win.contentView.children.forEach(function (child) {
        if (child && typeof child.setBounds === "function" && child.webContents && !child.webContents.isDestroyed()) {
          const u = child.webContents.getURL() || "";
          if (/^https?:\/\//i.test(u)) {
            child.setBounds({ x: 0, y: 0, width: cw, height: ch });
          }
        }
      });
    }
  } catch (_) {}
}

function bindPipWindow(win) {
  if (!win || win.isDestroyed() || trackedWindows.has(win)) return;
  if (!isPipWindow(win)) return;
  trackedWindows.add(win);

  try { win.setAspectRatio(16 / 9); } catch (_) {}

  const sync = function () {
    if (!win || win.isDestroyed()) return;
    if (!win.isVisible()) {
      getChildWebContents(win).forEach(restoreWebContents);
      return;
    }
    fitPipViews(win);
    getChildWebContents(win).forEach(function (wc) {
      applyPipOverlay(wc, win);
    });
  };

  win.on("show", function () {
    try {
      const wa = screen.getPrimaryDisplay().workArea;
      const b = win.getBounds();
      if (b.height > 300 && b.width === 480) {
        win.setBounds({ x: b.x, y: wa.y + wa.height - 270 - 16, width: 480, height: 270 });
      }
    } catch (_) {}
    sync();
    setTimeout(sync, 250);
  });
  win.on("resize", fitPipViews.bind(null, win));
  win.on("focus", sync);
  win.on("hide", function () {
    getChildWebContents(win).forEach(restoreWebContents);
  });
  win.on("close", function () {
    getChildWebContents(win).forEach(restoreWebContents);
  });

  const timer = setInterval(function () {
    if (!win || win.isDestroyed()) {
      clearInterval(timer);
      return;
    }
    if (win.isVisible()) sync();
  }, 600);

  if (win.isVisible()) sync();
}

function scanAllWindows() {
  try {
    BrowserWindow.getAllWindows().forEach(bindPipWindow);
  } catch (_) {}
}

app.on("browser-window-created", function (_ev, win) {
  setTimeout(function () { bindPipWindow(win); }, 80);
});

setInterval(scanAllWindows, 700);
scanAllWindows();

module.exports = { scanAllWindows, restoreWebContents };