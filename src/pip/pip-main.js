const { ipcMain } = require("electron");
const pipEngine = require("./pip-engine");

let initialized = false;
let ctrlApi = null;

function registerPipIpc(getMainWindow, onReturnToTab, resolveViewByWebContents) {
  if (initialized && ctrlApi) return ctrlApi;
  initialized = true;

  async function openPipForView(targetView) {
    return pipEngine.launchStreamPip(targetView, getMainWindow, onReturnToTab);
  }

  function closePip(focusTab = false) {
    pipEngine.closeStreamPip(Boolean(focusTab), getMainWindow, onReturnToTab);
  }

  function syncPipViewBounds() {}

  ipcMain.on("grace-pip:request-open", async (event) => {
    if (typeof resolveViewByWebContents === "function") {
      const v = resolveViewByWebContents(event.sender);
      if (v) await openPipForView(v);
    }
  });

  ipcMain.on("grace-pip:request-close", () => {
    closePip(false);
  });

  ipcMain.on("grace-pip:control", (_event, payload) => {
    if (payload && payload.action === "return-to-tab") {
      closePip(true);
    }
  });

  ctrlApi = {
    openPipForView,
    closePip,
    syncPipViewBounds,
    isPipOpenFor: (wc) => pipEngine.isStreamPipOpenFor(wc),
    getSourceWebContentsId: () => (typeof pipEngine.getSourceWebContentsId === "function" ? pipEngine.getSourceWebContentsId() : null)
  };

  return ctrlApi;
}

module.exports = { registerPipIpc };