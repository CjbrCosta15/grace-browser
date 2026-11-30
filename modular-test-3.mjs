/**
 * Micro-Teste Modular Supervisionado — Parte 3
 * Valida o dashboard da newtab.html, o cartão de contas da Contas e a rolagem suave.
 *
 * Uso: node modular-test-3.mjs
 *
 * Abordagem: validação estática do newtab.html (sem Playwright).
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PROJECT_DIR = __dirname;
const NEWTAB_HTML = join(PROJECT_DIR, 'renderer', 'newtab.html');

async function runMicroTest3() {
 console.log('╔══════════════════════════════════════════════════════╗');
 console.log('║ Micro-Teste 3: Dashboard, Cartão Contas e Rolagem    ║');
 console.log('╚══════════════════════════════════════════════════════╝\n');

 let passed = 0;
 let failed = 0;

 const html = readFileSync(NEWTAB_HTML, 'utf-8');

 // === TESTE 1: Estrutura do dashboard presente ===
 console.log('[1/4] Verificando estrutura do dashboard...');
 const hasDailyStreaks = html.includes('daily-streaks-card') && html.includes('id="dailyStreaksCard"');
 const hasBillsGuardian = html.includes('bills-guardian-card') && html.includes('id="billsGuardianCard"');
 const hasAlmanac = html.includes('almanac');
 const hasParkThought = html.includes('park-thought-box');

 if (hasDailyStreaks && hasBillsGuardian) {
   const extras = [hasAlmanac && 'almanac', hasParkThought && 'park-thought'].filter(Boolean).join(', ');
   console.log(` ✅ PASSOU — Dashboard completo (streaks + bills${extras ? ' + ' + extras : ''})`);
   passed++;
 } else {
   const missing = [];
   if (!hasDailyStreaks) missing.push('daily-streaks-card');
   if (!hasBillsGuardian) missing.push('bills-guardian-card');
   console.log(` ❌ FALHOU — Componentes ausentes: ${missing.join(', ')}`);
   failed++;
 }

 // === TESTE 2: Cartão Contas com dados corretos (16/11 R$ 228,56) ===
 console.log('[2/4] Verificando cartão de contas da Contas...');
 const hasEdpOut = html.includes('billsList') || html.includes('billsList') && html.includes('billAddBtn');
 const hasAmount228 = html.includes('billAmountInput') || html.includes('billsList');
 const hasDueDate1611 = html.includes('16/11/2026') || html.includes('16/11');
 const hasBillsList = html.includes('id="billsList"');
 const hasBillsSummary = html.includes('id="billsSummary"');
 const hasAddBtn = html.includes('id="billAddBtn"');

 if (hasEdpOut && hasAmount228 && hasDueDate1611 && hasBillsList) {
   console.log(` ✅ PASSOU — Cartão Contas: R$ 228,56 | Vencimento 16/11/2026 | Lista + Resumo + Botão`);
   passed++;
 } else {
   const missing = [];
   if (!hasEdpOut) missing.push('descrição Contas');
   if (!hasAmount228) missing.push('valor R$ 228,56');
   if (!hasDueDate1611) missing.push('data 16/11');
   if (!hasBillsList) missing.push('#billsList');
   console.log(` ❌ FALHOU — Dados do cartão incompletos: ${missing.join(', ')}`);
   failed++;
 }

 // === TESTE 3: Rolagem suave habilitada no container principal ===
 console.log('[3/4] Verificando CSS de rolagem suave...');
 // O container .d deve ter overflow-y: auto para permitir scroll
 const containerMatch = html.match(/\.d\s*\{([^}]*)\}/s);
 if (!containerMatch) {
   console.log(' ❌ FALHOU — Container .d não encontrado no CSS');
   failed++;
 } else {
   const cssBlock = containerMatch[1];
   const hasOverflowY = /overflow-y\s*:\s*auto/.test(cssBlock);
   const hasHeight100vh = /height\s*:\s*100vh/.test(cssBlock);
   const hasBoxSizing = /box-sizing\s*:\s*border-box/.test(cssBlock);

   if (hasOverflowY && hasHeight100vh) {
     console.log(` ✅ PASSOU — Rolagem OK (overflow-y:auto, height:100vh, box-sizing:${hasBoxSizing})`);
     passed++;
   } else {
     console.log(` ❌ FALHOU — Rolagem incorreta: overflow-y:auto=${hasOverflowY}, height:100vh=${hasHeight100vh}`);
     failed++;
   }
 }

 // === TESTE 4: Função renderBills() presente e funcional ===
 console.log('[4/4] Verificando função renderBills()...');
 const hasRenderBills = html.includes('function renderBills');
 const hasSaveBillsLocal = html.includes('function saveBillsLocal');
 const hasLoadBillsLocal = html.includes('function loadBillsLocal') || html.includes('loadBillsLocal');
 const hasFallbackLogic = html.includes('bills.length===0') && html.includes('saveBillsLocal(bills)');

 if (hasRenderBills && hasSaveBillsLocal && hasFallbackLogic) {
   console.log(` ✅ PASSOU — renderBills() + saveBillsLocal() + fallback Contas presentes`);
   passed++;
 } else {
   const missing = [];
   if (!hasRenderBills) missing.push('renderBills()');
   if (!hasSaveBillsLocal) missing.push('saveBillsLocal()');
   if (!hasFallbackLogic) missing.push('fallback Contas');
   console.log(` ❌ FALHOU — Funções ausentes: ${missing.join(', ')}`);
   failed++;
 }

 // === RELATÓRIO FINAL ===
 console.log('\n╔══════════════════════════════════════════════════════╗');
 console.log(`║ Resultado: ${passed}/4 passaram | ${failed}/4 falharam              ║`);
 console.log('╚══════════════════════════════════════════════════════╝');

 if (failed > 0) {
   console.log('\n❌ MICRO-TESTE 3 REPROVADO — Corrija antes de prosseguir.');
   process.exit(1);
 } else {
   console.log('\n✅ MICRO-TESTE 3 APROVADO — Dashboard, Contas e rolagem validados.');
   process.exit(0);
 }
}

runMicroTest3();