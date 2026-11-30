const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'build', '.git', 'dev-data', 'qa-data']);
const CHECK_EXTS = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json', '.md', '.txt', '.yml', '.yaml']);

const FORBIDDEN_RE = [
  { name: 'UC/EDP pessoal',     re: /(000120164900499|edponline|edp-out|edp-nov|GRACE_BILLS_QA_FIX|228\.56|OUT\/20|Luz\s*EDP)/i },
  { name: 'Modulo entrevista',  re: /(Entrevista\s*EN|interview-window|interview-prep)/i },
  { name: 'Legado ninja',       re: /(ninja-browser|C:\\Users\\Win\\clones)/i },
  { name: 'Assets terceiros',   re: /(akatsuki|uchiha|razao-e-sensibilidade|banner-lead-me-lord|banner-a-thousand-years)/i }
];

const FORBIDDEN_FILES = [
  'assets/theme-akatsuki.css',
  'assets/razao-e-sensibilidade.jpg',
  'renderer/interview-window.html',
  'renderer/interview-prep.js'
];

let errors = 0;

// 1) Checar sintaxe dos entrypoints
for (const js of ['main.js', 'private-main.js', 'preload.js']) {
  try {
    execSync('node --check "' + path.join(root, js) + '"', { stdio: 'pipe' });
  } catch (e) {
    console.error('[ERRO SINTAXE] ' + js + ': ' + e.message);
    errors++;
  }
}

// 2) Checar build.files no package.json
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const buildFiles = (pkg.build && Array.isArray(pkg.build.files)) ? pkg.build.files : [];
if (!buildFiles.includes('private-main.js')) {
  console.error('[ERRO BUILD] "private-main.js" ausente em package.json -> build.files');
  errors++;
}

// 3) Checar arquivos proibidos
for (const rel of FORBIDDEN_FILES) {
  if (fs.existsSync(path.join(root, rel))) {
    console.error('[ERRO ARQUIVO] Arquivo proibido presente no repo: ' + rel);
    errors++;
  }
}

// 4) Varredura de texto (ignora o proprio script de auditoria e package-lock.json)
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walk(full);
    } else if (e.isFile()) {
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (rel === 'scripts/audit-pre-push.js' || e.name === 'package-lock.json') continue;
      const ext = path.extname(e.name).toLowerCase();
      if (!CHECK_EXTS.has(ext)) continue;
      const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        for (const rule of FORBIDDEN_RE) {
          if (rule.re.test(lines[i])) {
            console.error('[VAZAMENTO - ' + rule.name + '] ' + rel + ':' + (i + 1) + ' -> ' + lines[i].trim().slice(0, 110));
            errors++;
          }
        }
      }
    }
  }
}
walk(root);

if (errors > 0) {
  console.error('\n[FALHOU] Auditoria pre-push encontrou ' + errors + ' problema(s). Push bloqueado.');
  process.exit(1);
}
console.log('[OK] Auditoria pre-push aprovada: sintaxe OK, build.files OK, 0 vazamentos de privacidade/copyright.');