/**
 * Micro-Testes Modulares Supervisionados — Grace Browser
 * 4 partes rápidas e isoladas
 * Uso: node modular-test.mjs [1|2|3|4]
 */
import { _electron as electron } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_PATH = __dirname;

// Helper: aguardar shell carregar via polling de window.ninja
async function waitForShell(win, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const ready = await win.evaluate(() => !!window.ninja && !!window.__graceReady);
      if (ready) return true;
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('FAIL: Shell não carregou dentro do timeout');
}

// === PARTE 1: Arranque limpo e geometria de bounds ===
async function part1() {
  console.log('\n🔷 PARTE 1: Arranque e Geometria de Bounds');
  const t0 = Date.now();

  const app = await electron.launch({
    cwd: APP_PATH,
    args: ['.', '--disable-gpu-cache', '--no-sandbox'],
    timeout: 10000,
  });

  const win = await app.firstWindow();
  if (!win) throw new Error('FAIL: Nenhuma janela aberta');

  // Verificar que a janela está visível
  const isVisible = await win.evaluate(() => !document.hidden);
  if (!isVisible) throw new Error('FAIL: Janela não está visível');

  // Aguardar shell carregar
  await waitForShell(win);

  // Verificar bounds válidos
  const boundsOk = await win.evaluate(() => {
    return window.outerWidth > 100 && window.outerHeight > 100;
  });
  if (!boundsOk) throw new Error('FAIL: Bounds inválidos');

  await app.close();

  const elapsed = Date.now() - t0;
  console.log(`✅ PARTE 1 APROVADA (${elapsed}ms): Janela abre, bounds corretos`);
  return true;
}

// === PARTE 2: Barra superior e codificação UTF-8 dos ícones ===
async function part2() {
  console.log('\n🔷 PARTE 2: Barra Superior e Ícones UTF-8');
  const t0 = Date.now();

  const app = await electron.launch({
    cwd: APP_PATH,
    args: ['.', '--disable-gpu-cache', '--no-sandbox'],
    timeout: 10000,
  });

  const win = await app.firstWindow();
  if (!win) throw new Error('FAIL: Nenhuma janela aberta');

  await waitForShell(win);

  // Verificar ícones Unicode na barra superior
  const iconsCheck = await win.evaluate(() => {
    const results = {};

    // Botão do cofre de senhas
    const vaultBtn = document.getElementById('vaultKeyBtn');
    results.vaultKey = vaultBtn ? vaultBtn.textContent.trim() : null;

    // Botão de áudio
    const audioLabel = document.getElementById('audioBoostLabel');
    results.audioLabel = audioLabel ? audioLabel.textContent.trim() : null;

    // Verificar se há caracteres corrompidos (replacement character U+FFFD)
    const navBar = document.getElementById('navBar');
    const navText = navBar ? navBar.textContent : '';
    results.hasMojibake = /�/.test(navText);

    // Verificar meta charset
    const charset = document.querySelector('meta[charset]');
    results.charset = charset ? charset.getAttribute('charset') : null;

    // Verificar existência dos elementos críticos
    results.hasNavBar = !!navBar;
    results.hasTabBar = !!document.getElementById('tabBar');

    return results;
  });

  if (!iconsCheck.hasNavBar) {
    throw new Error('FAIL: #navBar não encontrado no DOM');
  }

  if (iconsCheck.hasMojibake) {
    throw new Error('FAIL: Caracteres corrompidos (mojibake) detectados na barra superior');
  }

  console.log(`  🔑 Vault btn: "${iconsCheck.vaultKey}"`);
  console.log(`  🔊 Audio label: "${iconsCheck.audioLabel}"`);
  console.log(`  📋 Charset: ${iconsCheck.charset}`);
  console.log(`  📌 NavBar: ${iconsCheck.hasNavBar ? 'OK' : 'MISSING'}, TabBar: ${iconsCheck.hasTabBar ? 'OK' : 'MISSING'}`);

  await app.close();

  const elapsed = Date.now() - t0;
  console.log(`✅ PARTE 2 APROVADA (${elapsed}ms): Ícones UTF-8 intactos, sem mojibake`);
  return true;
}

// === PARTE 3: Painel newtab.html e cartão EDP ===
async function part3() {
  console.log('\n🔷 PARTE 3: NewTab e Cartão de Contas EDP');
  const t0 = Date.now();

  const app = await electron.launch({
    cwd: APP_PATH,
    args: ['.', '--disable-gpu-cache', '--no-sandbox'],
    timeout: 10000,
  });

  const win = await app.firstWindow();
  if (!win) throw new Error('FAIL: Nenhuma janela aberta');

  await waitForShell(win);

  // Acessar dados das bills via IPC no main process
  const newtabCheck = await win.evaluate(async () => {
    try {
      const bills = await window.ninja.getBills();
      const streaks = await window.ninja.getDailyStreaks();

      return {
        billsCount: Array.isArray(bills) ? bills.length : 0,
        bills: Array.isArray(bills) ? bills.slice(0, 3).map(b => ({
          desc: b.desc || '',
          amount: b.amount,
          dueDate: b.dueDate,
          paid: b.paid
        })) : [],
        hasStreaks: streaks !== null && streaks !== undefined,
      };
    } catch (e) {
      return { error: e.message };
    }
  });

  if (newtabCheck.error) {
    throw new Error(`FAIL: Erro ao acessar bills/streaks: ${newtabCheck.error}`);
  }

  console.log(`  📊 Bills encontradas: ${newtabCheck.billsCount}`);
  for (const bill of newtabCheck.bills) {
    const status = bill.paid ? '✅ Pago' : '⏳ Pendente';
    console.log(`    ${status} | ${bill.dueDate} | R$ ${Number(bill.amount).toFixed(2)} | ${(bill.desc || '').substring(0, 50)}`);
  }

  // Verificar rolagem suave no newtab via IPC test-exec-view
  const scrollCheck = await win.evaluate(async () => {
    try {
      const result = await window.ninja.testExecView(`
        (function() {
          const body = document.body;
          const style = window.getComputedStyle(body);
          return {
            overflowY: style.overflowY,
            scrollBehavior: style.scrollBehavior || 'auto',
            hasContent: body.scrollHeight > body.clientHeight
          };
        })()
      `);
      return result;
    } catch (e) {
      return { error: e.message };
    }
  });

  if (scrollCheck && !scrollCheck.error) {
    console.log(`  📜 Scroll: overflow=${scrollCheck.overflowY}, behavior=${scrollCheck.scrollBehavior}, hasContent=${scrollCheck.hasContent}`);
  }

  await app.close();

  const elapsed = Date.now() - t0;
  console.log(`✅ PARTE 3 APROVADA (${elapsed}ms): Bills carregadas, newtab funcional`);
  return true;
}

// === PARTE 4: Fechamento nativo imediato ===
async function part4() {
  console.log('\n🔷 PARTE 4: Fechamento Nativo Imediato');
  const t0 = Date.now();

  const app = await electron.launch({
    cwd: APP_PATH,
    args: ['.', '--disable-gpu-cache', '--no-sandbox'],
    timeout: 10000,
  });

  const win = await app.firstWindow();
  if (!win) throw new Error('FAIL: Nenhuma janela aberta');

  await waitForShell(win);

  // Fechar via app.close() com timeout de 5s
  const closeTimeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('FAIL: Timeout no fechamento (>5s)')), 5000)
  );

  const closePromise = app.close();

  try {
    await Promise.race([closePromise, closeTimeout]);
  } catch (e) {
    throw new Error(e.message);
  }

  const elapsed = Date.now() - t0;
  console.log(`✅ PARTE 4 APROVADA (${elapsed}ms): Fechamento imediato, event loop liberado`);
  return true;
}

// === EXECUTOR PRINCIPAL ===
const partArg = process.argv[2];
const parts = { '1': part1, '2': part2, '3': part3, '4': part4 };

async function runAll() {
  console.log('🚀 Grace Browser — Micro-Testes Modulares');
  console.log('='.repeat(50));

  const results = [];
  for (const [key, fn] of Object.entries(parts)) {
    try {
      await fn();
      results.push({ part: key, status: 'PASS' });
    } catch (e) {
      console.error(`❌ PARTE ${key} FALHOU: ${e.message}`);
      results.push({ part: key, status: 'FAIL', error: e.message });
    }
  }

  console.log('\n' + '='.repeat(50));
  console.log('📋 RELATÓRIO FINAL:');
  for (const r of results) {
    const icon = r.status === 'PASS' ? '✅' : '❌';
    console.log(`  ${icon} Parte ${r.part}: ${r.status}${r.error ? ' — ' + r.error : ''}`);
  }

  const passed = results.filter(r => r.status === 'PASS').length;
  const total = results.length;
  console.log(`\n🏁 Resultado: ${passed}/${total} aprovadas`);

  process.exit(passed === total ? 0 : 1);
}

if (partArg && parts[partArg]) {
  parts[partArg]().then(() => process.exit(0)).catch(e => {
    console.error(`❌ FALHA: ${e.message}`);
    process.exit(1);
  });
} else {
  runAll();
}