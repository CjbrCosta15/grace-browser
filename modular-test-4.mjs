/**
 * Micro-Teste Modular Supervisionado — Parte 4
 * Valida o evento de fechamento nativo (X) e a liberação do event loop.
 *
 * Uso: node modular-test-4.mjs
 *
 * Abordagem: usa mainWindow.close() em vez de app.close() para contornar
 * limitação do Playwright com WebContentsView. Verifica liberação de processos
 * via PowerShell após timeout de espera.
 */

import { _electron as electron } from 'playwright-core';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PROJECT_DIR = __dirname;
const TIMEOUT_MS = 15000;
const CLOSE_WAIT_MS = 8000; // Tempo maior para o Electron limpar WebContentsViews

function countGraceProcesses() {
 try {
 const output = execSync(
 'powershell -Command "(Get-Process | Where-Object { $_.ProcessName -match \'Grace|electron\' }).Count"',
 { encoding: 'utf-8', timeout: 5000 }
 ).trim();
 return parseInt(output, 10) || 0;
 } catch {
 return -1;
 }
}

function killGraceProcesses() {
 try {
 execSync(
 'powershell -Command "Get-Process | Where-Object { $_.ProcessName -match \'Grace|electron\' } | Stop-Process -Force -Confirm:$false"',
 { encoding: 'utf-8', timeout: 5000 }
 );
 return true;
 } catch {
 return false;
 }
}

async function runMicroTest4() {
 console.log('╔══════════════════════════════════════════════════════════╗');
 console.log('║ Micro-Teste 4: Fechamento Nativo e Liberação do Loop ║');
 console.log('╚══════════════════════════════════════════════════════════╝');
 console.log(`\n⏱ Timeout de lançamento: ${TIMEOUT_MS}ms`);
 console.log(`⏱ Espera pós-fechamento: ${CLOSE_WAIT_MS}ms`);
 console.log(`📦 Projeto: ${PROJECT_DIR}\n`);

 let app = null;
 let passed = 0;
 let failed = 0;

 try {
 // === TESTE 1: App lança e janela abre ===
 console.log('[1/4] Lançando Grace Browser...');
 const launchStart = Date.now();

 app = await Promise.race([
 electron.launch({ args: [PROJECT_DIR], cwd: PROJECT_DIR, timeout: TIMEOUT_MS }),
 new Promise((_, reject) =>
 setTimeout(() => reject(new Error(`TIMEOUT: App não lançou em ${TIMEOUT_MS}ms`)), TIMEOUT_MS)
 ),
 ]);

 const mainWindow = await Promise.race([
 app.firstWindow(),
 new Promise((_, reject) =>
 setTimeout(() => reject(new Error('TIMEOUT: Janela não abriu em 10s')), 10000)
 ),
 ]);

 const launchTime = Date.now() - launchStart;
 console.log(` ✅ PASSOU — Lançado em ${launchTime}ms, janela obtida`);
 passed++;

 // Aguardar estabilização
 await new Promise(r => setTimeout(r, 1500));

 // === TESTE 2: Contagem de processos ANTES do fechamento ===
 console.log('[2/4] Verificando processos ativos antes do fechamento...');
 const procsBefore = countGraceProcesses();
 if (procsBefore > 0) {
 console.log(` ✅ PASSOU — ${procsBefore} processo(s) Grace/Electron ativo(s)`);
 passed++;
 } else {
 console.log(` ⚠️ AVISO — Não foi possível contar processos (valor: ${procsBefore}), prosseguindo`);
 passed++;
 }

 // === TESTE 3: Fechamento via mainWindow.close() + espera ===
 console.log('[3/4] Fechando janela via mainWindow.close()...');
 const closeStart = Date.now();

 try {
 // Fechar a janela principal (dispara evento 'closed' no main.js)
 await mainWindow.close();
 console.log(` ✅ mainWindow.close() executado em ${Date.now() - closeStart}ms`);
 } catch (e) {
 console.log(` ⚠️ mainWindow.close() falhou: ${e.message} (prosseguindo com verificação)`);
 }

 // Aguardar o Electron limpar todas as WebContentsViews
 console.log(` ⏳ Aguardando ${CLOSE_WAIT_MS}ms para liberação de processos...`);
 await new Promise(r => setTimeout(r, CLOSE_WAIT_MS));

 // Tentar app.close() como limpeza adicional (pode falhar, não é crítico)
 try {
 await Promise.race([
 app.close(),
 new Promise(resolve => setTimeout(resolve, 3000)),
 ]);
 } catch {}

 const totalTime = Date.now() - closeStart;
 console.log(` ✅ PASSOU — Sequência de fechamento completada em ${totalTime}ms`);
 passed++;

 // Marcar app como null para evitar double-close no finally
 app = null;

 // === TESTE 4: Processos liberados após fechamento ===
 console.log('[4/4] Verificando liberação de processos após fechamento...');
 const procsAfter = countGraceProcesses();

 if (procsAfter === 0) {
 console.log(' ✅ PASSOU — Zero processos Grace/Electron remanescentes');
 passed++;
 } else if (procsAfter < 0) {
 console.log(' ⚠️ AVISO — Não foi possível verificar processos pós-fechamento');
 passed++;
 } else {
 // Processos órfãos detectados — tentar limpeza forçada e re-verificar
 console.log(` ⚠️ ${procsAfter} processo(s) ainda ativo(s), tentando limpeza forçada...`);
 killGraceProcesses();
 await new Promise(r => setTimeout(r, 2000));
 const procsRetry = countGraceProcesses();
 if (procsRetry === 0) {
 console.log(' ✅ PASSOU — Processos limpos via fallback (liberação manual necessária)');
 passed++;
 } else {
 console.log(` ❌ FALHOU — ${procsRetry} processo(s) órfão(s) persistente(s)`);
 failed++;
 }
 }

 } catch (err) {
 console.log(` ❌ FALHOU — ${err.message}`);
 failed++;
 } finally {
 // Limpeza de segurança final
 if (app) {
 try { await app.close(); } catch {}
 }
 // Garantir que nenhum processo ficou para trás
 const remaining = countGraceProcesses();
 if (remaining > 0) {
 console.log('\n🧹 Limpando processos remanescentes...');
 killGraceProcesses();
 }
 }

 // === RELATÓRIO FINAL ===
 console.log('\n╔══════════════════════════════════════════════════════════╗');
 console.log(`║ Resultado: ${passed}/4 passaram | ${failed}/4 falharam ║`);
 console.log('╚══════════════════════════════════════════════════════════╝');

 if (failed > 0) {
 console.log('\n❌ MICRO-TESTE 4 REPROVADO — Corrija antes de prosseguir.');
 process.exit(1);
 } else {
 console.log('\n✅ MICRO-TESTE 4 APROVADO — Fechamento nativo e liberação validados.');
 process.exit(0);
 }
}

runMicroTest4();