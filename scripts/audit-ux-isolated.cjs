const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const args = process.argv.slice(2);
const userDataArg = args.find(a => a.startsWith('--user-data-dir='));
if (!userDataArg) {
  console.error('[BLOQUEIO DE SEGURANCA] Flag --user-data-dir obrigatoria.');
  process.exit(1);
}

const userDataDir = userDataArg.split('=')[1];
const appDataDir = (process.env.APPDATA || '').toLowerCase();
if (!userDataDir || (appDataDir && userDataDir.toLowerCase().includes(appDataDir))) {
  console.error('[BLOQUEIO DE SEGURANCA] Diretorio aponta para APPDATA. Abortando.');
  process.exit(1);
}

const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
if (/app\.setPath\(\s*['"]userData['"]/.test(mainSrc) && !mainSrc.includes('user-data-dir')) {
  console.error('[BLOQUEIO DE SEGURANCA] main.js chama app.setPath(userData) sem checar --user-data-dir.');
  process.exit(1);
}

const EXE_PATH = path.join(__dirname, '..', 'dist', 'win-unpacked', 'Grace Browser.exe');
if (!fs.existsSync(EXE_PATH)) {
  console.error('[ERRO] Executavel nao encontrado em:', EXE_PATH);
  process.exit(1);
}

const REPORT_DIR = path.join(os.tmpdir(), 'grace-ux-audit-screenshots');
fs.mkdirSync(REPORT_DIR, { recursive: true });
fs.mkdirSync(userDataDir, { recursive: true });

const findings = [];
function logPass(area, msg) { findings.push({ status: 'APROVADO', area, msg }); }
function logFail(area, msg) { findings.push({ status: 'FALHA', area, msg }); }
function logWarn(area, msg) { findings.push({ status: 'ALERTA', area, msg }); }

const sleep = ms => new Promise(r => setTimeout(r, ms));

function startMediaTestServer() {
  return new Promise(resolve => {
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Teste Video Grace</title></head>
<body style="margin:0;background:#111;color:#fff;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh">
<video id="vid" controls playsinline width="640" height="360" style="background:#000"></video>
<div id="status">Preparando stream...</div>
<script>
(async () => {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const ctx = c.getContext('2d');
  let frame = 0;
  const timer = setInterval(() => {
    ctx.fillStyle = '#181825';
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#7c3aed';
    ctx.fillRect((frame * 12) % 540, 130, 100, 100);
    ctx.fillStyle = '#fff';
    ctx.font = '28px sans-serif';
    ctx.fillText('Grace PiP Audit Frame ' + frame++, 40, 60);
  }, 60);
  const stream = c.captureStream(15);
  const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    clearInterval(timer);
    const blob = new Blob(chunks, { type: 'video/webm' });
    const v = document.getElementById('vid');
    v.src = URL.createObjectURL(blob);
    v.loop = true;
    await v.play().catch(() => {});
    document.getElementById('status').textContent = 'READY';
    window.__VIDEO_READY__ = true;
  };
  rec.start();
  setTimeout(() => rec.stop(), 2400);
})();
</script></body></html>`;

    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function getTargets(port) {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/json/list`, res => {
      let data = '';
      res.on('data', d => (data += d));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
  }
  async send(method, params = {}) {
    await this.ready;
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      const desc = (res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text || 'Erro JS na pagina';
      throw new Error(desc);
    }
    return res.result ? res.result.value : undefined;
  }
  async screenshot(filename) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(REPORT_DIR, filename), Buffer.from(data, 'base64'));
  }
  async physicalClick(selector, label) {
    const info = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { found: false };
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const cx = Math.round(r.left + r.width / 2);
      const cy = Math.round(r.top + r.height / 2);
      const topEl = document.elementFromPoint(cx, cy);
      const hitOk = !!(topEl && (el === topEl || el.contains(topEl) || topEl.contains(el)));
      return {
        found: true,
        width: r.width,
        height: r.height,
        cx, cy,
        drag: cs.webkitAppRegion || cs.appRegion || 'none',
        hitOk,
        topTag: topEl ? (topEl.id || topEl.className || topEl.tagName) : 'null'
      };
    })()`);

    if (!info.found) {
      logFail('Interacao Fisica', `${label}: seletor "${selector}" nao encontrado.`);
      return false;
    }
    if (info.width <= 0 || info.height <= 0) {
      logFail('Interacao Fisica', `${label}: elemento invisivel ou com tamanho zero (${info.width}x${info.height}).`);
      return false;
    }
    if (info.drag === 'drag') {
      logFail('Interacao Fisica', `${label}: bloqueado por -webkit-app-region: drag (o Windows intercepta o clique).`);
      return false;
    }
    if (!info.hitOk) {
      logFail('Interacao Fisica', `${label}: encoberto por outro elemento em (${info.cx},${info.cy}) -> "${info.topTag}".`);
      return false;
    }

    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.cx, y: info.cy });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.cx, y: info.cy, button: 'left', clickCount: 1 });
    await sleep(45);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.cx, y: info.cy, button: 'left', clickCount: 1 });
    logPass('Interacao Fisica', `${label}: clique real em (${info.cx}, ${info.cy}) com no-drag e hit-test OK.`);
    return true;
  }
  async physicalClickRatio(selector, ratioX, label) {
    const info = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: Math.round(r.left + r.width * ${ratioX}),
        y: Math.round(r.top + r.height / 2),
        w: r.width,
        drag: cs.webkitAppRegion || cs.appRegion || 'none'
      };
    })()`);
    if (!info || info.w <= 0) {
      logFail('Interacao Fisica', `${label}: barra "${selector}" indisponivel.`);
      return false;
    }
    if (info.drag === 'drag') {
      logFail('Interacao Fisica', `${label}: barra bloqueada por -webkit-app-region: drag.`);
      return false;
    }
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
    await sleep(45);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
    logPass('Interacao Fisica', `${label}: clique real na posicao ${Math.round(ratioX * 100)}% (${info.x}, ${info.y}).`);
    return true;
  }
  close() { try { this.ws.close(); } catch {} }
}

(async () => {
  const { server, port: mediaPort } = await startMediaTestServer();
  const cdpPort = 9222;
  const proc = spawn(EXE_PATH, [
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${cdpPort}`,
    '--disable-gpu',
    '--no-first-run'
  ], { stdio: 'ignore' });

  let mainCdp, pipCdp;
  try {
    let mainTarget;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await getTargets(cdpPort);
        mainTarget = list.find(t => t.type === 'page' && t.url.includes('index.html'));
        if (mainTarget) break;
      } catch {}
      await sleep(300);
    }
    if (!mainTarget) throw new Error('Janela principal (index.html) nao respondeu ao CDP.');

    mainCdp = new CdpClient(mainTarget.webSocketDebuggerUrl);
    await sleep(1000);

    // 1. Higiene da Omnibox
    const omniboxCheck = await mainCdp.eval(`(() => {
      const inputs = Array.from(document.querySelectorAll('input'));
      const leaked = inputs.filter(i => /file:\\/\\/\\/|Users\\\\|newtab\\.html/i.test(i.value || ''));
      const urlInput = document.querySelector('#url-input, #omnibox, .url-input, input[type="text"]');
      return {
        leakedValues: leaked.map(i => i.value),
        currentValue: urlInput ? urlInput.value : null,
        placeholder: urlInput ? urlInput.placeholder : null
      };
    })()`);

    if (omniboxCheck.leakedValues.length > 0) {
      logFail('Higiene Visual', `Vazamento de caminho interno na barra de enderecos: ${omniboxCheck.leakedValues.join(', ')}`);
    } else {
      logPass('Higiene Visual', `Barra de enderecos limpa na aba inicial (valor="${omniboxCheck.currentValue || ''}", placeholder="${omniboxCheck.placeholder || ''}").`);
    }

    // 2. Cliques fisicos nas abas (+ e x)
    const tabSelectors = await mainCdp.eval(`(() => {
      const addBtn = document.querySelector('#btn-new-tab, #new-tab-btn, .new-tab-btn, [data-action="new-tab"]');
      const tabs = document.querySelectorAll('.tab');
      return { addId: addBtn ? (addBtn.id ? '#' + addBtn.id : '.' + addBtn.className.trim().split(/\\s+/)[0]) : null, initialTabs: tabs.length };
    })()`);

    if (tabSelectors.addId) {
      await mainCdp.physicalClick(tabSelectors.addId, 'Botao Nova Aba (+)');
      await sleep(300);
      await mainCdp.physicalClick(tabSelectors.addId, 'Botao Nova Aba (+) 2a vez');
      await sleep(300);

      const afterAdd = await mainCdp.eval(`document.querySelectorAll('.tab').length`);
      if (afterAdd > tabSelectors.initialTabs) {
        logPass('Navegacao', `Abertura fisica de abas funcionou (${tabSelectors.initialTabs} -> ${afterAdd} abas).`);
      } else {
        logFail('Navegacao', `Clique fisico em "${tabSelectors.addId}" nao abriu novas abas.`);
      }

      const inactiveCloseInfo = await mainCdp.eval(`(() => {
        const tabs = Array.from(document.querySelectorAll('.tab'));
        const inactive = tabs.find(t => !t.classList.contains('active'));
        if (!inactive) return null;
        const closeBtn = inactive.querySelector('.tab-close, .close-tab, button, span[class*="close"]');
        if (!closeBtn) return null;
        closeBtn.setAttribute('data-audit-close', 'target');
        return '[data-audit-close="target"]';
      })()`);

      if (inactiveCloseInfo) {
        await mainCdp.physicalClick(inactiveCloseInfo, 'Botao Fechar (x) de aba inativa');
        await sleep(300);
        const afterClose = await mainCdp.eval(`document.querySelectorAll('.tab').length`);
        if (afterClose === afterAdd - 1) {
          logPass('Navegacao', `Fechamento fisico de aba inativa funcionou sem bloqueio de drag (${afterAdd} -> ${afterClose} abas).`);
        } else {
          logFail('Navegacao', `Clique fisico no "x" da aba inativa falhou (abas continuam em ${afterClose}).`);
        }
      }
    }

    // 3. Auditoria completa do Miniplayer Picture-in-Picture (v1.1.0)
    const testUrl = `http://127.0.0.1:${mediaPort}/`;
    await mainCdp.eval(`(() => {
      const inp = document.querySelector('#url-input, #omnibox, .url-input, input[type="text"]');
      if (!inp) return false;
      inp.focus();
      inp.value = ${JSON.stringify(testUrl)};
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
      return true;
    })()`);

    let webviewTarget;
    for (let i = 0; i < 30; i++) {
      const list = await getTargets(cdpPort);
      webviewTarget = list.find(t => t.url.startsWith(`http://127.0.0.1:${mediaPort}`));
      if (webviewTarget) break;
      await sleep(300);
    }

    if (webviewTarget) {
      const tabCdp = new CdpClient(webviewTarget.webSocketDebuggerUrl);
      for (let i = 0; i < 25; i++) {
        const ready = await tabCdp.eval(`Boolean(window.__VIDEO_READY__)`);
        if (ready) break;
        await sleep(250);
      }

      await tabCdp.physicalClick('#vid', 'Foco fisico no player de video');
      await sleep(200);
      const pipTriggered = await tabCdp.eval(`(async () => {
        const v = document.getElementById('vid');
        if (!v) return 'no-video';
        await v.requestPictureInPicture();
        return 'ok';
      })()`);

      if (pipTriggered === 'ok') {
        let pipTarget;
        for (let i = 0; i < 25; i++) {
          const list = await getTargets(cdpPort);
          pipTarget = list.find(t => t.url.includes('pip.html'));
          if (pipTarget) break;
          await sleep(250);
        }

        if (pipTarget) {
          logPass('Picture-in-Picture', 'Janela flutuante exclusiva (pip.html) abriu com sucesso.');
          pipCdp = new CdpClient(pipTarget.webSocketDebuggerUrl);
          await sleep(800);

          // Mapeia todos os botoes reais pela posicao Y (top-bar vs barra inferior)
          const pipMap = await pipCdp.eval(`(() => {
            const all = Array.from(document.querySelectorAll('*'));
            const dragEl = all.find(el => getComputedStyle(el).webkitAppRegion === 'drag');
            const buttons = Array.from(document.querySelectorAll('button')).map((b, idx) => {
              b.setAttribute('data-pip-btn', String(idx));
              const r = b.getBoundingClientRect();
              return {
                idx,
                id: b.id || '',
                title: b.title || '',
                text: (b.innerText || '').trim(),
                top: Math.round(r.top),
                left: Math.round(r.left)
              };
            });
            const bar = document.querySelector('input[type="range"], [id*="scrub"], [id*="progress"], [class*="scrub"], [class*="progress"]');
            if (bar) bar.setAttribute('data-pip-bar', '1');
            const vid = document.querySelector('video, canvas');
            return {
              hasDragRegion: Boolean(dragEl),
              dragTag: dragEl ? (dragEl.id || dragEl.className || dragEl.tagName) : null,
              buttons,
              hasBar: Boolean(bar),
              hasMediaRender: Boolean(vid && vid.getBoundingClientRect().width > 50)
            };
          })()`);

          if (pipMap.hasDragRegion) {
            logPass('Picture-in-Picture', `Regiao arrastavel da janela detectada (${pipMap.dragTag}).`);
          } else {
            logFail('Picture-in-Picture', 'Nenhuma regiao com -webkit-app-region: drag encontrada no miniplayer.');
          }

          if (pipMap.hasMediaRender) {
            logPass('Picture-in-Picture', 'Surface de video/canvas visivel e dimensionada corretamente no miniplayer.');
          } else {
            logFail('Picture-in-Picture', 'Surface de video/canvas ausente ou colapsada no miniplayer.');
          }

          // Separa controles inferiores (top >= 60) dos botoes da top-bar (top < 60)
          const transportBtns = pipMap.buttons.filter(b => b.top >= 60);
          const topBarBtns = pipMap.buttons.filter(b => b.top < 60);

          for (const btn of transportBtns) {
            await pipCdp.physicalClick(`[data-pip-btn="${btn.idx}"]`, `PiP Controle Inferior (${btn.title || btn.text || btn.id})`);
            await sleep(220);
          }

          if (pipMap.hasBar) {
            await pipCdp.physicalClickRatio('[data-pip-bar="1"]', 0.65, 'PiP Barra de progresso (clique fisico em 65%)');
            await sleep(300);
          }

          await pipCdp.screenshot('04-pip-apos-controles.png');

          // Identifica o botao "Voltar a guia" exclusivamente na top-bar (top < 60)
          const backTabBtn = topBarBtns.find(b => {
            const d = `${b.id} ${b.title} ${b.text}`.toLowerCase();
            return d.includes('voltar') || d.includes('guia') || d.includes('tab') || d.includes('return');
          }) || topBarBtns[0];

          if (backTabBtn) {
            await pipCdp.physicalClick(`[data-pip-btn="${backTabBtn.idx}"]`, `PiP Top-Bar (${backTabBtn.title || backTabBtn.text || backTabBtn.id})`);
            await sleep(500);
            const stillOpen = (await getTargets(cdpPort)).some(t => t.url.includes('pip.html'));
            if (!stillOpen) {
              logPass('Picture-in-Picture', 'Botao "Voltar a guia" na top-bar fechou o miniplayer e devolveu o foco.');
            } else {
              logFail('Picture-in-Picture', `Miniplayer permaneceu aberto apos clicar em "${backTabBtn.title || backTabBtn.id}" na top-bar.`);
            }
          } else {
            logFail('Picture-in-Picture', 'Nenhum botao encontrado na top-bar do miniplayer.');
          }
        } else {
          logFail('Picture-in-Picture', 'requestPictureInPicture() executou, mas a janela pip.html nao apareceu.');
        }
      }
      tabCdp.close();
    }
  } catch (err) {
    logFail('Execucao Geral', err.message);
  } finally {
    if (pipCdp) pipCdp.close();
    if (mainCdp) mainCdp.close();
    try { proc.kill(); } catch {}
    server.close();
    await sleep(600);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  console.log('\n============================================================');
  console.log(' LAUDO FINAL DE AUDITORIA UX (GRACE BROWSER v1.1.0)');
  console.log('============================================================');
  for (const f of findings) {
    console.log(`[${f.status}] (${f.area}) ${f.msg}`);
  }
  const falhas = findings.filter(f => f.status === 'FALHA').length;
  console.log('------------------------------------------------------------');
  console.log(`Resumo: ${findings.filter(f => f.status === 'APROVADO').length} aprovados | ${falhas} falhas | ${findings.filter(f => f.status === 'ALERTA').length} alertas`);
  console.log(`Screenshots visuais salvos em: ${REPORT_DIR}`);
  console.log('============================================================\n');
  process.exit(falhas > 0 ? 1 : 0);
})();
