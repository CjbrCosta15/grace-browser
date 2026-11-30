
(function() {
  var GLOSSARY = {
    'SAP SuccessFactors': 'Suite cloud de HCM (Human Capital Management) da SAP lider em gestao de pessoas.',
    'Employee Central': 'Modulo central (Core HR) de dados cadastrais e organizacionais dos colaboradores.',
    'Foundation Objects': 'Objetos estruturais da empresa (Legal Entity, Business Unit, Division, Department, Cost Center).',
    'Generic Objects': 'Objetos configuraveis via MDF (Metadata Framework).',
    'Effective Dating': 'Data de vigencia: historico temporal que define quando uma alteracao passa a valer.',
    'Event Reason': 'Motivo do evento: define por que o registro mudou (Contratacao, Promocao, Transferencia).',
    'Workflow': 'Fluxo de aprovacao antes de efetivar uma alteracao no sistema.',
    'Target Population': 'Populacao-alvo sobre a qual um papel tem permissao de agir.',
    'Role-Based Permissions': 'RBP: controle de acesso baseado em papeis (Quem ve O Que e Sobre Quem).',
    'Business Rule': 'Regra de negocio condicional (If/Then) para validar campos ou acionar Workflows.',
    'Provisioning': 'Ambiente de backend restrito a consultores certificados para ativar recursos e Data Models.',
    'Admin Center': 'Painel administrativo principal usado pelo administrador no dia a dia.',
    'Instance': 'Ambiente do cliente onde os usuarios acessam o SAP SuccessFactors.',
    'Onboarding': 'Modulo de integracao de novos colaboradores.',
    'Recruiting': 'Modulo de recrutamento e selecao do SuccessFactors.',
    'People Profile': 'Perfil unificado do colaborador onde ficam os blocos de informacoes pessoais e de trabalho.',
    'Action Search': 'Barra de pesquisa global para navegar rapidamente para qualquer ferramenta ou colaborador.',
    'Proxy Management': 'Configuracao que autoriza um usuario a agir em nome de outro (Proxy).',
    'HCM': 'Human Capital Management (Gestao de Capital Humano).',
    'SaaS': 'Software as a Service (Software em nuvem).'
  };

  // Se ja estiver ativo, desativa e restaura o texto original
  if (window.__graceSapActive) {
    window.__graceSapActive = false;
    var oldBar = document.getElementById('grace-sap-xp-bar');
    if (oldBar) oldBar.remove();
    document.querySelectorAll('.grace-sap-injected-box').forEach(function(el) { el.remove(); });
    document.querySelectorAll('.grace-sap-orig-hidden').forEach(function(el) {
      el.style.display = '';
      el.classList.remove('grace-sap-orig-hidden');
    });
    return { active: false, count: 0 };
  }
  window.__graceSapActive = true;

  if (!document.getElementById('grace-sap-css')) {
    var s = document.createElement('style');
    s.id = 'grace-sap-css';
    s.textContent = [
      '#grace-sap-xp-bar { position:fixed; top:0; left:0; right:0; height:42px; background:#121417 !important; color:#f2efe9 !important; border-bottom:2px solid #c5a059 !important; display:flex !important; align-items:center !important; justify-content:space-between !important; padding:0 20px !important; z-index:2147483647 !important; font-family:system-ui,sans-serif !important; font-size:13.5px !important; box-shadow:0 4px 16px rgba(0,0,0,0.65) !important; }',
      '.grace-sap-injected-box { background:#181b22 !important; color:#f2efe9 !important; border:1px solid rgba(197,160,89,0.55) !important; border-left:5px solid #c5a059 !important; border-radius:10px !important; padding:16px 20px !important; margin:14px 0 !important; line-height:1.7 !important; font-size:16px !important; box-shadow:0 4px 14px rgba(0,0,0,0.3) !important; font-family:system-ui,sans-serif !important; }',
      '.grace-sap-injected-box.grace-sap-done { border-left-color:#10b981 !important; opacity:0.62 !important; }',
      '.grace-sap-term { background:rgba(197,160,89,0.28) !important; color:#fbbf24 !important; border:1px solid #c5a059 !important; border-radius:5px !important; padding:1px 6px !important; margin:0 2px !important; font-weight:700 !important; cursor:help !important; display:inline-block !important; }',
      '.grace-sap-actions { display:flex !important; gap:10px !important; margin-top:12px !important; padding-top:8px !important; border-top:1px solid rgba(255,255,255,0.1) !important; }',
      '.grace-sap-btn { background:rgba(197,160,89,0.22) !important; color:#fcd34d !important; border:1px solid #c5a059 !important; border-radius:6px !important; padding:5px 12px !important; font-size:12.5px !important; font-weight:700 !important; cursor:pointer !important; }',
      '.grace-sap-btn.done-btn { background:rgba(16,185,129,0.22) !important; color:#34d399 !important; border-color:#10b981 !important; }'
    ].join('\n');
    document.head.appendChild(s);
  }

  // Funcao que monta texto + badges dourados usando apenas createElement/textContent (Zero innerHTML!)
  window.__graceRenderRichText = function(container, rawText) {
    while (container.firstChild) container.removeChild(container.firstChild);
    var clean = (rawText || '').replace(/\[\[/g, '').replace(/\]\]/g, '');
    var terms = Object.keys(GLOSSARY).sort(function(a, b) { return b.length - a.length; });
    var segments = [{ text: clean, isTerm: false }];

    terms.forEach(function(term) {
      var nextSegments = [];
      segments.forEach(function(seg) {
        if (seg.isTerm) {
          nextSegments.push(seg);
          return;
        }
        var parts = seg.text.split(term);
        for (var i = 0; i < parts.length; i++) {
          if (parts[i]) nextSegments.push({ text: parts[i], isTerm: false });
          if (i < parts.length - 1) nextSegments.push({ text: term, isTerm: true, tip: GLOSSARY[term] });
        }
      });
      segments = nextSegments;
    });

    segments.forEach(function(seg) {
      if (seg.isTerm) {
        var badge = document.createElement('span');
        badge.className = 'grace-sap-term';
        badge.textContent = seg.text + ' \u2139\uFE0F';
        badge.title = seg.tip;
        container.appendChild(badge);
      } else {
        container.appendChild(document.createTextNode(seg.text));
      }
    });
  };

  var candidates = Array.from(document.querySelectorAll('p, li, dd, blockquote')).filter(function(el) {
    if (el.closest('nav, header, footer, aside, #grace-sap-xp-bar, [role="navigation"], [class*="sidebar"], [class*="sidenav"], [class*="toc"], [class*="menu"], a')) return false;
    if (el.getBoundingClientRect().left < 340 && window.innerWidth > 900) return false;
    var txt = (el.innerText || '').trim();
    return txt.length >= 25 && !el.querySelector('p, li');
  });

  var xp = Number(localStorage.getItem('grace_sap_xp') || 0);
  var done = 0;

  var bar = document.createElement('div');
  bar.id = 'grace-sap-xp-bar';
  var barLeft = document.createElement('div');
  barLeft.textContent = '\uD83C\uDF93 Modo Estudo SAP Ativo \u00B7 Traduzindo para PT-BR e destacando termos SAP em dourado (passe o rato em \u2139\uFE0F)';
  var barRight = document.createElement('div');
  barRight.id = 'grace-sap-st';
  barRight.style.cssText = 'color:#fbbf24;font-weight:700;';
  barRight.textContent = '\u26A1 ' + xp + ' XP \u00B7 0/' + candidates.length + ' cartoes concluidos';
  bar.appendChild(barLeft);
  bar.appendChild(barRight);
  document.body.appendChild(bar);

  window.__graceSapCards = [];

  candidates.forEach(function(el, idx) {
    var origText = (el.innerText || '').trim();
    el.classList.add('grace-sap-orig-hidden');
    el.style.display = 'none';

    var cardBox = document.createElement('div');
    cardBox.className = 'grace-sap-injected-box';

    var textDiv = document.createElement('div');
    textDiv.id = 'grace-sap-text-' + idx;
    window.__graceRenderRichText(textDiv, origText);

    var act = document.createElement('div');
    act.className = 'grace-sap-actions';

    var bToggle = document.createElement('button');
    bToggle.className = 'grace-sap-btn';
    bToggle.id = 'grace-sap-trbtn-' + idx;
    bToggle.textContent = '\u23F3 Traduzindo PT-BR...';
    bToggle.onclick = function(ev) {
      ev.stopPropagation();
      var item = window.__graceSapCards[idx];
      if (!item) return;
      if (item.showingPt) {
        window.__graceRenderRichText(textDiv, item.en);
        bToggle.textContent = '\uD83C\uDDE7\uD83C\uDDF7 Ver em Portugues (SAP)';
        item.showingPt = false;
      } else if (item.pt) {
        window.__graceRenderRichText(textDiv, item.pt);
        bToggle.textContent = '\uD83C\uDDFA\uD83C\uDDF8 Ver Original (EN)';
        item.showingPt = true;
      }
    };

    var bDone = document.createElement('button');
    bDone.className = 'grace-sap-btn done-btn';
    bDone.textContent = '\u2713 Entendi (+10 XP)';
    bDone.onclick = function(ev) {
      ev.stopPropagation();
      if (!cardBox.classList.contains('grace-sap-done')) {
        cardBox.classList.add('grace-sap-done');
        bDone.textContent = '\u2713 Concluido (+10 XP!)';
        xp += 10; done++;
        localStorage.setItem('grace_sap_xp', String(xp));
        barRight.textContent = '\u26A1 ' + xp + ' XP \u00B7 ' + done + '/' + candidates.length + ' cartoes concluidos';
        try {
          var ctx = new (window.AudioContext || window.webkitAudioContext)();
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.frequency.setValueAtTime(587.33, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
          g.gain.setValueAtTime(0.12, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
          osc.connect(g); g.connect(ctx.destination);
          osc.start(); osc.stop(ctx.currentTime + 0.25);
        } catch(e) {}
      }
    };

    act.appendChild(bToggle);
    act.appendChild(bDone);
    cardBox.appendChild(textDiv);
    cardBox.appendChild(act);
    el.parentNode.insertBefore(cardBox, el.nextSibling);

    window.__graceSapCards.push({ idx: idx, en: origText, pt: '', showingPt: false });
  });

  return { active: true, count: candidates.length };
})();
