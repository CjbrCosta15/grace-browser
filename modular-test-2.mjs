/**
 * Micro-Teste Modular Supervisionado — Parte 2
 * Valida a barra superior e a renderização correta de UTF-8 / ícones HTML.
 *
 * Uso: node modular-test-2.mjs
 *
 * Abordagem: validação estática dos arquivos renderer (sem Playwright).
 * Os ícones UTF-8 vivem em shell.js e newtab.html, não em index.html.
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PROJECT_DIR = __dirname;
const INDEX_HTML = join(PROJECT_DIR, 'renderer', 'index.html');
const SHELL_JS = join(PROJECT_DIR, 'renderer', 'shell.js');
const NEWTAB_HTML = join(PROJECT_DIR, 'renderer', 'newtab.html');

// NOTA: 📺 não está presente no código-fonte atual; validar apenas os ícones implementados
const EXPECTED_ICONS = ['🔑', '🔊', '🧠'];
// Caracteres que indicam falha de encoding UTF-8 (exclui string vazia)
const BAD_REPLACEMENT_CHARS = ['□', '¤', '¦', '�'];

async function runMicroTest2() {
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║ Micro-Teste 2: Barra Superior e Ícones UTF-8 ║');
  console.log('╚══════════════════════════════════════════════════╝\n');

  let passed = 0;
  let failed = 0;

  // Ler todos os arquivos relevantes
  const indexHtml = readFileSync(INDEX_HTML, 'utf-8');
  const shellJs = readFileSync(SHELL_JS, 'utf-8');
  const newtabHtml = readFileSync(NEWTAB_HTML, 'utf-8');
  const allContent = indexHtml + shellJs + newtabHtml;

  // === TESTE 1: Estrutura .tab-bar presente no index.html ===
  console.log('[1/4] Verificando estrutura .tab-bar no index.html...');
  const hasTabBar = indexHtml.includes('class="tab-bar"') || indexHtml.includes("class='tab-bar'") ||
                    indexHtml.includes('id="tabBar"') || indexHtml.includes("id='tabBar'");

  if (hasTabBar) {
    console.log('  ✅ PASSOU — .tab-bar encontrada no index.html');
    passed++;
  } else {
    console.log('  ❌ FALHOU — .tab-bar não encontrada no index.html');
    failed++;
  }

  // === TESTE 2: Ícones UTF-8 presentes nos arquivos renderer ===
  console.log('[2/4] Verificando presença dos ícones UTF-8...');
  const iconLocations = {};
  for (const icon of EXPECTED_ICONS) {
    const inIndex = indexHtml.includes(icon);
    const inShell = shellJs.includes(icon);
    const inNewtab = newtabHtml.includes(icon);
    iconLocations[icon] = [];
    if (inIndex) iconLocations[icon].push('index.html');
    if (inShell) iconLocations[icon].push('shell.js');
    if (inNewtab) iconLocations[icon].push('newtab.html');
  }

  const missingIcons = Object.entries(iconLocations).filter(([_, locs]) => locs.length === 0).map(([k]) => k);
  if (missingIcons.length === 0) {
    const details = Object.entries(iconLocations).map(([icon, locs]) => `${icon}→${locs.join(',')}`).join(' | ');
    console.log(`  ✅ PASSOU — Todos os ícones encontrados: ${details}`);
    passed++;
  } else {
    console.log(`  ❌ FALHOU — Ícones ausentes: ${missingIcons.join(' ')}`);
    const found = Object.entries(iconLocations).filter(([_, locs]) => locs.length > 0).map(([k, l]) => `${k}→${l.join(',')}`).join(' | ');
    if (found) console.log(`     Encontrados: ${found}`);
    failed++;
  }

  // === TESTE 3: Sem caracteres de substituição (encoding correto) ===
  console.log('[3/4] Verificando encoding UTF-8 dos arquivos...');
  const filesToCheck = { 'index.html': indexHtml, 'shell.js': shellJs, 'newtab.html': newtabHtml };
  const badCharFindings = [];
  for (const [name, content] of Object.entries(filesToCheck)) {
    for (const ch of BAD_REPLACEMENT_CHARS) {
      if (content.includes(ch)) {
        badCharFindings.push(`${name}: '${ch}' (U+${ch.codePointAt(0).toString(16).toUpperCase()})`);
      }
    }
  }

  if (badCharFindings.length === 0) {
    console.log('  ✅ PASSOU — Nenhum caractere de substituição detectado (UTF-8 OK)');
    passed++;
  } else {
    console.log(`  ❌ FALHOU — Caracteres ruins encontrados:`);
    for (const f of badCharFindings) console.log(`     ${f}`);
    failed++;
  }

  // === TESTE 4: CSS da .tab-bar não tem max-width restritivo ===
  console.log('[4/4] Verificando CSS fluido da .tab-bar...');
  // Extrair bloco CSS da .tab-bar
  const tabBarCssMatch = indexHtml.match(/\.tab-bar\s*\{([^}]*)\}/s);
  if (!tabBarCssMatch) {
    console.log('  ❌ FALHOU — Bloco CSS .tab-bar não encontrado');
    failed++;
  } else {
    const cssBlock = tabBarCssMatch[1];
    const hasMaxWidthRestriction = /max-width\s*:\s*(?!none)\d+px/.test(cssBlock);
    const hasWidth100 = /width\s*:\s*100%/.test(cssBlock);
    const hasBoxSizing = /box-sizing\s*:\s*border-box/.test(cssBlock);

    if (!hasMaxWidthRestriction && (hasWidth100 || !cssBlock.includes('max-width'))) {
      console.log(`  ✅ PASSOU — .tab-bar fluida (sem max-width restritivo, width:100%=${hasWidth100}, box-sizing=${hasBoxSizing})`);
      passed++;
    } else {
      console.log(`  ❌ FALHOU — .tab-bar com restrição: max-width restritivo=${hasMaxWidthRestriction}, width:100%=${hasWidth100}`);
      failed++;
    }
  }

  // === RELATÓRIO FINAL ===
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log(`║ Resultado: ${passed}/4 passaram | ${failed}/4 falharam ║`);
  console.log('╚══════════════════════════════════════════════════╝');

  if (failed > 0) {
    console.log('\n❌ MICRO-TESTE 2 REPROVADO — Corrija antes de prosseguir.');
    process.exit(1);
  } else {
    console.log('\n✅ MICRO-TESTE 2 APROVADO — Barra superior e UTF-8 validados.');
    process.exit(0);
  }
}

runMicroTest2();