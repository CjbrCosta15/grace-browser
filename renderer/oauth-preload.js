
if (!/youtube\.com|youtu\.be/i.test(window.location.hostname || '')) {
  const { webFrame } = require('electron');
  const stealthScript = `
  (function() {
    try {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });

      if (!window.chrome) window.chrome = {};
      if (!window.chrome.runtime) window.chrome.runtime = { id: undefined };
      if (!window.chrome.app) {
        window.chrome.app = {
          isInstalled: false,
          InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
          RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' }
        };
      }
      if (!window.chrome.csi) window.chrome.csi = function() { return {}; };
      if (!window.chrome.loadTimes) window.chrome.loadTimes = function() { return {}; };

      const cleanBrands = [
        { brand: 'Chromium', version: '130' },
        { brand: 'Google Chrome', version: '130' },
        { brand: 'Not?A_Brand', version: '99' }
      ];
      const cleanFullList = [
        { brand: 'Chromium', version: '130.0.6723.117' },
        { brand: 'Google Chrome', version: '130.0.6723.117' },
        { brand: 'Not?A_Brand', version: '99.0.0.0' }
      ];
      const fakeUAData = {
        brands: cleanBrands,
        mobile: false,
        platform: 'Windows',
        getHighEntropyValues: function() {
          return Promise.resolve({
            architecture: 'x86',
            bitness: '64',
            brands: cleanBrands,
            fullVersionList: cleanFullList,
            mobile: false,
            model: '',
            platform: 'Windows',
            platformVersion: '15.0.0',
            uaFullVersion: '130.0.6723.117',
            wow64: false
          });
        },
        toJSON: function() {
          return { brands: cleanBrands, mobile: false, platform: 'Windows' };
        }
      };
      Object.defineProperty(navigator, 'userAgentData', {
        get: () => fakeUAData,
        configurable: true
      });
    } catch (e) {}
  })();
  `;
  try { webFrame.executeJavaScript(stealthScript); } catch (e) {}
}
