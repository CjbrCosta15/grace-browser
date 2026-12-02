(function () {
  if (window.__graceNeuroBarV2) return;
  window.__graceNeuroBarV2 = true;

  var DRAWER_WIDTH = 320;
  var drawerOpen = false;
  var lowStimMode = localStorage.getItem('grace_low_stim_mode') !== 'false';

  function findUrlInput() {
    return (
      document.getElementById('url-input') ||
      document.getElementById('url') ||
      document.getElementById('address-bar') ||
      Array.from(document.querySelectorAll('input')).find(function (inp) {
        var ph = (inp.placeholder || '').toLowerCase();
        return ph.indexOf('url') !== -1 || ph.indexOf('pesquisar') !== -1 || ph.indexOf('digitar') !== -1;
      })
    );
  }

  function findRealNavBarAndUrlBox(urlInput) {
    var child = urlInput;
    var parent = urlInput.parentElement;

    // Sobe na arvore DOM ate encontrar a barra inteira que contem os botoes da direita (Historico, Notas, Leitura, SAP)
    while (parent && parent.tagName !== 'BODY' && parent.tagName !== 'HTML') {
      var txt = (parent.textContent || '').toLowerCase();
      var wideEnough = parent.getBoundingClientRect().width >= window.innerWidth * 0.8;
      var hasToolbarItems =
        txt.indexOf('hist\u00f3rico') !== -1 ||
        txt.indexOf('historico') !== -1 ||
        txt.indexOf('notas') !== -1 ||
        txt.indexOf('leitura') !== -1 ||
        txt.indexOf('25:00') !== -1;

      if (wideEnough && hasToolbarItems) {
        return { navBar: parent, urlBox: child };
      }
      child = parent;
      parent = parent.parentElement;
    }
    return null;
  }

  function injectStyles() {
    var old = document.getElementById('grace-neuro-bar-css');
    if (old) old.remove();
    var st = document.createElement('style');
    st.id = 'grace-neuro-bar-css';
    st.textContent = [
      '.grace-neuro-nav { display: flex !important; align-items: center !important; gap: 8px !important; padding: 0 12px !important; box-sizing: border-box !important; }',
      '.grace-neuro-url-box { flex: 1 1 auto !important; max-width: 820px !important; min-width: 280px !important; margin: 0 auto !important; }',
      '#grace-neuro-right-cluster { display: flex !important; align-items: center !important; gap: 6px !important; flex-shrink: 0 !important; margin-left: 8px !important; -webkit-app-region: no-drag; }',
      '.grace-calm-btn { height: 30px; min-width: 32px; padding: 0 10px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.10); background: rgba(255,255,255,0.05); color: #d4d7de; font-size: 12.5px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; transition: background 0.15s ease, border-color 0.15s ease; white-space: nowrap; }',
      '.grace-calm-btn:hover { background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.22); color: #ffffff; }',
      '.grace-calm-btn.active { background: rgba(148, 163, 184, 0.22); border-color: rgba(197, 160, 89, 0.70); color: #ffffff; }',
      '.grace-calm-btn .grace-dot { width: 6px; height: 6px; border-radius: 50%; background: #c5a059; display: none; }',
      '.grace-calm-btn.has-badge .grace-dot { display: inline-block; }',
      '#grace-neuro-drawer { display: none; position: fixed; top: 82px; right: 0; bottom: 0; width: ' + DRAWER_WIDTH + 'px; background: #14161c; border-left: 1px solid rgba(255,255,255,0.10); z-index: 2147483640; padding: 14px; box-sizing: border-box; overflow-y: auto; font-family: system-ui, -apple-system, sans-serif; color: #e5e7eb; }',
      '#grace-neuro-drawer.open { display: flex; flex-direction: column; gap: 12px; }',
      '.grace-drawer-header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.08); }',
      '.grace-drawer-title { font-size: 13.5px; font-weight: 600; color: #f3f4f6; }',
      '.grace-drawer-close { background: transparent; border: 1px solid rgba(255,255,255,0.12); color: #9ca3af; width: 26px; height: 26px; border-radius: 6px; cursor: pointer; font-size: 15px; line-height: 1; }',
      '.grace-drawer-close:hover { background: rgba(255,255,255,0.10); color: #ffffff; }',
      '.grace-drawer-section { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 10px; padding: 11px; display: flex; flex-direction: column; gap: 8px; }',
      '.grace-drawer-sec-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.7px; color: #9ca3af; }',
      '.grace-drawer-items { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }',
      '#grace-neuro-drawer button, #grace-neuro-drawer .grace-sprint-chip { max-width: 100%; font-size: 12px !important; }',
      '.grace-lowstim-toggle { display: flex; align-items: center; justify-content: space-between; background: rgba(148,163,184,0.08); border: 1px solid rgba(255,255,255,0.09); border-radius: 8px; padding: 9px 11px; font-size: 12.5px; cursor: pointer; }',
      '.grace-lowstim-pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.10); color: #cbd5e1; font-weight: 600; }',
      'body.grace-low-stim .grace-lowstim-pill { background: rgba(16, 185, 129, 0.22); color: #a7f3d0; }',
      'body.grace-low-stim #grace-neuro-drawer button, body.grace-low-stim #grace-neuro-drawer .grace-sprint-chip { filter: saturate(0.55); box-shadow: none !important; }',
      '/* GRACE_NEURO_PANEL_CSS */',
      '.grace-neuro-subpanel { display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; background: rgba(16,185,129,0.06); border: 1px solid rgba(16,185,129,0.18); border-radius: 9px; }',
      '.grace-neuro-subpanel.disabled { opacity: 0.48; }',
      '.grace-neuro-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 2px; font-size: 12px; color: #d1d5db; cursor: pointer; user-select: none; }',
      '.grace-neuro-row:hover { color: #ffffff; }',
      '.grace-neuro-row small { display: block; font-size: 10px; color: #9ca3af; }',
      '.grace-neuro-switch { width: 32px; height: 18px; border-radius: 999px; background: rgba(255,255,255,0.14); position: relative; flex-shrink: 0; transition: background 0.15s ease; }',
      '.grace-neuro-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #e5e7eb; transition: transform 0.15s ease; }',
      '.grace-neuro-row.on .grace-neuro-switch { background: rgba(16,185,129,0.65); }',
      '.grace-neuro-row.on .grace-neuro-switch::after { transform: translateX(14px); background: #ffffff; }',
      '.grace-intent-box { display: flex; flex-direction: column; gap: 5px; margin-top: 2px; padding-top: 7px; border-top: 1px solid rgba(255,255,255,0.08); }',
      '.grace-intent-label { font-size: 10.5px; font-weight: 600; color: #c5a059; letter-spacing: 0.3px; }',
      '.grace-intent-row { display: flex; gap: 5px; }',
      '.grace-intent-input { flex: 1; background: rgba(0,0,0,0.28); border: 1px solid rgba(255,255,255,0.12); border-radius: 6px; padding: 5px 8px; color: #f3f4f6; font-size: 11.5px; outline: none; }',
      '.grace-intent-input:focus { border-color: rgba(197,160,89,0.65); }',
      '.grace-intent-clear { background: transparent; border: 1px solid rgba(255,255,255,0.12); color: #9ca3af; border-radius: 6px; padding: 0 7px; cursor: pointer; font-size: 11px; }',
      '.grace-intent-clear:hover { color: #ffffff; background: rgba(255,255,255,0.08); }',
      '.grace-tab-gentle-alert { display: none; font-size: 11px; color: #fde68a; background: rgba(245,158,11,0.12); border: 1px solid rgba(245,158,11,0.28); border-radius: 7px; padding: 6px 8px; line-height: 1.35; }',
      '.grace-ruler-size-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 2px 2px 4px 2px; font-size: 11px; color: #9ca3af; }',
      '.grace-ruler-sizes { display: flex; gap: 4px; }',
      '.grace-ruler-size-btn { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); color: #cbd5e1; border-radius: 5px; padding: 2px 7px; font-size: 10.5px !important; cursor: pointer; }',
      '.grace-ruler-size-btn:hover { background: rgba(255,255,255,0.14); color: #ffffff; }',
      '.grace-ruler-size-btn.active { background: rgba(16,185,129,0.28); border-color: rgba(16,185,129,0.6); color: #ffffff; font-weight: 600; }'
    ].join('\n');
    document.head.appendChild(st);
  }

  function setDrawerState(open) {
    drawerOpen = Boolean(open);
    if (drawerOpen) {
      var nb = document.getElementById('notebookPanel');
      var nbBtn = document.getElementById('notebookBtn');
      var hp = document.getElementById('historyPanel');
      var hpBtn = document.getElementById('historyToggleBtn');
      var closedOther = false;
      if (nb && nb.classList.contains('open')) { nb.classList.remove('open'); if (nbBtn) nbBtn.classList.remove('active'); closedOther = true; }
      if (hp && hp.classList.contains('open')) { hp.classList.remove('open'); if (hpBtn) hpBtn.classList.remove('active'); closedOther = true; }
      if (closedOther && window.ninja && window.ninja.setSidePanelWidth) {
        window.ninja.setSidePanelWidth(0);
      }
    }
    var drawer = document.getElementById('grace-neuro-drawer');
    var menuBtn = document.getElementById('grace-calm-menu-btn');
    if (drawer) drawer.classList.toggle('open', drawerOpen);
    if (menuBtn) menuBtn.classList.toggle('active', drawerOpen);
    if (window.graceNeuroAPI && window.graceNeuroAPI.setRightDrawer) {
      window.graceNeuroAPI.setRightDrawer(drawerOpen ? DRAWER_WIDTH : 0);
    }
  }
  window.__graceCloseNeuroDrawer = function () {
    if (drawerOpen) setDrawerState(false);
  };

  function applyLowStimVisual() {
    document.body.classList.toggle('grace-low-stim', lowStimMode);
    var pill = document.getElementById('grace-lowstim-pill');
    if (pill) pill.textContent = lowStimMode ? 'Ativo' : 'Padr\u00e3o';
  }

  function classifyAndMove(el, secFocus, secStudy, secNav, refs) {
    if (!el || el.id === 'grace-neuro-right-cluster') return;
    var txt = (el.textContent || '').toLowerCase();
    var title = (el.title || '').toLowerCase();
    var idStr = (el.id || '').toLowerCase();
    var combined = txt + ' ' + title + ' ' + idStr;

    if (!refs.sapBtn && combined.indexOf('sap') !== -1) refs.sapBtn = el;
    if (!refs.incogBtn && (combined.indexOf('an\u00f4nima') !== -1 || combined.indexOf('anonima') !== -1 || combined.indexOf('incognito') !== -1)) {
      refs.incogBtn = el;
    }
    if (combined.indexOf('pendente') !== -1 || combined.indexOf('duolingo/coddy') !== -1) {
      refs.hasAlert = true;
    }

    if (
      combined.indexOf('25m') !== -1 ||
      combined.indexOf('25:00') !== -1 ||
      combined.indexOf('xp') !== -1 ||
      combined.indexOf('foco') !== -1 ||
      combined.indexOf('pendente') !== -1 ||
      combined.indexOf('pomodoro') !== -1 ||
      combined.indexOf('sprint') !== -1 ||
      combined.indexOf('timer') !== -1
    ) {
      secFocus.appendChild(el);
    } else if (
      combined.indexOf('sap') !== -1 ||
      combined.indexOf('leitura') !== -1 ||
      combined.indexOf('nota') !== -1 ||
      combined.indexOf('pensamento') !== -1 ||
      combined.indexOf('brain') !== -1 ||
      combined.indexOf('split') !== -1 ||
      combined.indexOf('divid') !== -1 ||
      txt.indexOf('\uD83E\uDDE0') !== -1
    ) {
      secStudy.appendChild(el);
    } else {
      secNav.appendChild(el);
    }
  }

  function fixVisibleMojibake() {
    var nodes = document.querySelectorAll('a, button, span, div');
    nodes.forEach(function (n) {
      if (n.children.length === 0 && n.textContent && n.textContent.indexOf('B\u00c3\u00adblia') !== -1) {
        n.textContent = n.textContent.replace(/B\u00c3\u00adblia/g, 'B\u00edblia');
      }
    });
  }

  function organizeToolbar() {
    var urlInput = findUrlInput();
    if (!urlInput) return;

    var found = findRealNavBarAndUrlBox(urlInput);
    if (!found) return;

    var navBar = found.navBar;
    var urlBox = found.urlBox;

    injectStyles();
    navBar.classList.add('grace-neuro-nav');
    urlBox.classList.add('grace-neuro-url-box');

    // Criar gaveta lateral direita
    var drawer = document.createElement('aside');
    drawer.id = 'grace-neuro-drawer';
    var navRect = navBar.getBoundingClientRect();
    drawer.style.top = Math.max(78, Math.round(navRect.bottom)) + 'px';

    drawer.innerHTML = [
      '<div class="grace-drawer-header">',
      '  <span class="grace-drawer-title">Menu &amp; Ferramentas</span>',
      '  <button class="grace-drawer-close" id="grace-drawer-close-btn" title="Fechar (Esc)">\u00d7</button>',
      '</div>',
      '<div class="grace-lowstim-toggle" id="grace-lowstim-toggle" title="Ativa ou pausa todos os ajustes de conforto sensorial (TEA/TDAH)">',
      '  <span>\uD83C\uDF3F Conforto Sensorial (TEA/TDAH)</span>',
      '  <span class="grace-lowstim-pill" id="grace-lowstim-pill">Ativo</span>',
      '</div>',
      '<!-- GRACE_NEURO_SUBPANEL_HTML -->',
      '<div class="grace-neuro-subpanel" id="grace-neuro-subpanel">',
      '  <div class="grace-neuro-row" data-neuro-key="reduceMotion" title="Congela animacoes, carrosseis e transicoes bruscas nos sites">',
      '    <div>Trava de Anima\u00e7\u00f5es<small>TEA: reduz sobrecarga visual</small></div>',
      '    <span class="grace-neuro-switch"></span>',
      '  </div>',
      '  <div class="grace-neuro-row" data-neuro-key="warmPaper" title="Aplica pelicula ambar suave sobre paginas muito brancas">',
      '    <div>Filtro Papel Quente<small>TEA: luz suave \u00b7 Alt+Shift+W</small></div>',
      '    <span class="grace-neuro-switch"></span>',
      '  </div>',
      '  <div class="grace-neuro-row" data-neuro-key="readingRuler" title="Faixa horizontal que acompanha o mouse para nao perder a linha">',
      '    <div>R\u00e9gua de Leitura<small>TDAH: foco na linha \u00b7 Alt+Shift+R</small></div>',
      '    <span class="grace-neuro-switch"></span>',
      '  </div>',
      '  <div class="grace-neuro-row" data-neuro-key="calmTypography" title="Aumenta espaco entre linhas e letras nos textos sem mexer em codigo">',
      '    <div>Tipografia Calma<small>TEA/TDAH: leitura mais leve</small></div>',
      '    <span class="grace-neuro-switch"></span>',
      '  </div>',
      '  <div class="grace-neuro-row" data-neuro-key="muteByDefault" title="Silencia novas abas automaticamente para evitar sustos de autoplay">',
      '    <div>Abas Silenciosas<small>TEA: bloqueia susto de autoplay</small></div>',
      '    <span class="grace-neuro-switch"></span>',
      '  </div>',
      '  <div class="grace-intent-box">',
      '    <span class="grace-intent-label">\uD83E\uDDED \u00c2ncora de Inten\u00e7\u00e3o (TDAH)</span>',
      '    <div class="grace-intent-row">',
      '      <input type="text" id="grace-intent-input" class="grace-intent-input" placeholder="Agora estou focando em..." spellcheck="false" />',
      '      <button type="button" id="grace-intent-clear" class="grace-intent-clear" title="Limpar intencao">\u00d7</button>',
      '    </div>',
      '  </div>',
      '  <div class="grace-tab-gentle-alert" id="grace-tab-gentle-alert"></div>',
      '</div>',
      '<div class="grace-drawer-section">',
      '  <div class="grace-drawer-sec-label">1. Foco &amp; Ritmo</div>',
      '  <div class="grace-drawer-items" id="grace-sec-focus"></div>',
      '</div>',
      '<div class="grace-drawer-section">',
      '  <div class="grace-drawer-sec-label">2. Estudo &amp; Leitura</div>',
      '  <div class="grace-drawer-items" id="grace-sec-study"></div>',
      '</div>',
      '<div class="grace-drawer-section">',
      '  <div class="grace-drawer-sec-label">3. Navega\u00e7\u00e3o &amp; Sistema</div>',
      '  <div class="grace-drawer-items" id="grace-sec-nav"></div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(drawer);


    var secFocus = document.getElementById('grace-sec-focus');
    var secStudy = document.getElementById('grace-sec-study');
    var secNav = document.getElementById('grace-sec-nav');
    var refs = { sapBtn: null, incogBtn: null, hasAlert: false };

    function sweepRightItems() {
      var children = Array.from(navBar.children);
      var urlIdx = children.indexOf(urlBox);
      if (urlIdx === -1) return;
      for (var i = urlIdx + 1; i < children.length; i++) {
        var el = children[i];
        if (!el || el.id === 'grace-neuro-right-cluster') continue;
        classifyAndMove(el, secFocus, secStudy, secNav, refs);
      }

      // Recolher o botao "Importar Brave" da barra de favoritos para a secao 3
      var allEls = Array.from(document.querySelectorAll('button, a, div'));
      var importBtn = allEls.find(function (b) {
        if (drawer.contains(b)) return false;
        var t = (b.textContent || '').trim().toLowerCase();
        return t.indexOf('importar brave') !== -1 && b.children.length <= 2;
      });
      if (importBtn) secNav.appendChild(importBtn);
    }

    sweepRightItems();

    // Criar os 4 botoes limpos no canto direito da barra principal (igual ao Brave)
    var rightCluster = document.createElement('div');
    rightCluster.id = 'grace-neuro-right-cluster';

    var btnFocus = document.createElement('button');
    btnFocus.className = 'grace-calm-btn' + (refs.hasAlert ? ' has-badge' : '');
    btnFocus.title = 'Foco, Pomodoro e Sprints';
    btnFocus.innerHTML = '<span>\u23F1\uFE0F</span><span class="grace-dot"></span>';
    btnFocus.onclick = function () { setDrawerState(!drawerOpen); };

    var btnSap = document.createElement('button');
    btnSap.className = 'grace-calm-btn';
    btnSap.title = 'Modo SAP (Traduzir Aula)';
    btnSap.textContent = '\uD83C\uDF93 SAP';
    btnSap.onclick = function () {
      if (refs.sapBtn) refs.sapBtn.click();
      else if (window.graceSapBridge && window.graceSapBridge.toggleSapStudyMode) {
        window.graceSapBridge.toggleSapStudyMode();
      }
    };

    var btnPriv = document.createElement('button');
    btnPriv.className = 'grace-calm-btn';
    btnPriv.title = 'Nova Janela Privada (Ctrl+Shift+N)';
    /* GRACE_PRIV_ICON_SVG */ btnPriv.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d8b4fe" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M3 11h18"/><path d="M6 11l1.5-5h9L18 11"/><circle cx="8" cy="16" r="2.7"/><circle cx="16" cy="16" r="2.7"/><path d="M10.7 16h2.6"/></svg>'; btnPriv.style.borderColor = 'rgba(216,180,254,0.28)';
    btnPriv.onclick = function () {
      if (refs.incogBtn) refs.incogBtn.click();
      else if (window.graceSapBridge && window.graceSapBridge.createIncognitoTab) {
        window.graceSapBridge.createIncognitoTab();
      }
    };

    var btnMenu = document.createElement('button');
    btnMenu.id = 'grace-calm-menu-btn';
    btnMenu.className = 'grace-calm-btn';
    btnMenu.title = 'Menu organizado (Foco, Estudo, Hist\u00f3rico, Notas)';
    btnMenu.textContent = '\u2630';
    btnMenu.style.fontSize = '15px';
    btnMenu.onclick = function () { setDrawerState(!drawerOpen); };

    rightCluster.appendChild(btnFocus);
    rightCluster.appendChild(btnSap);
    rightCluster.appendChild(btnPriv);
    rightCluster.appendChild(btnMenu);
    navBar.appendChild(rightCluster);

    document.getElementById('grace-drawer-close-btn').onclick = function () { setDrawerState(false); };
    // GRACE_NEURO_SUBPANEL_LOGIC
    var neuroPrefsState = {
      master: lowStimMode,
      reduceMotion: true,
      warmPaper: false,
      readingRuler: false,
      rulerHeight: 110,
      calmTypography: false,
      muteByDefault: false
    };

    function renderNeuroSubpanel() {
      var sub = document.getElementById('grace-neuro-subpanel');
      if (sub) sub.classList.toggle('disabled', !neuroPrefsState.master);
      var rows = document.querySelectorAll('#grace-neuro-subpanel .grace-neuro-row');
      for (var r = 0; r < rows.length; r++) {
        var k = rows[r].getAttribute('data-neuro-key');
        rows[r].classList.toggle('on', Boolean(neuroPrefsState.master && neuroPrefsState[k]));
      }
      var curH = neuroPrefsState.rulerHeight || 110;
      var sBtns = document.querySelectorAll('#grace-ruler-size-row .grace-ruler-size-btn');
      for (var sb = 0; sb < sBtns.length; sb++) {
        sBtns[sb].classList.toggle('active', Number(sBtns[sb].getAttribute('data-ruler-h')) === curH);
      }
    }

    function pushNeuroPrefs() {
      renderNeuroSubpanel();
      if (window.graceNeuroAPI && window.graceNeuroAPI.setNeuroPrefs) {
        window.graceNeuroAPI.setNeuroPrefs(neuroPrefsState).catch(function () {});
      }
    }

    document.getElementById('grace-lowstim-toggle').onclick = function () {
      lowStimMode = !lowStimMode;
      neuroPrefsState.master = lowStimMode;
      localStorage.setItem('grace_low_stim_mode', String(lowStimMode));
      applyLowStimVisual();
      pushNeuroPrefs();
    };

    var neuroRows = document.querySelectorAll('#grace-neuro-subpanel .grace-neuro-row');
    for (var nr = 0; nr < neuroRows.length; nr++) {
      (function (row) {
        row.onclick = function () {
          var key = row.getAttribute('data-neuro-key');
          if (!neuroPrefsState.master) {
            lowStimMode = true;
            neuroPrefsState.master = true;
            localStorage.setItem('grace_low_stim_mode', 'true');
            applyLowStimVisual();
          }
          neuroPrefsState[key] = !neuroPrefsState[key];
          pushNeuroPrefs();
        };
      })(neuroRows[nr]);
    }

    var rulerSizeBtns = document.querySelectorAll('#grace-ruler-size-row .grace-ruler-size-btn');
    for (var rb = 0; rb < rulerSizeBtns.length; rb++) {
      (function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          neuroPrefsState.rulerHeight = Number(btn.getAttribute('data-ruler-h')) || 110;
          if (!neuroPrefsState.master || !neuroPrefsState.readingRuler) {
            lowStimMode = true;
            neuroPrefsState.master = true;
            neuroPrefsState.readingRuler = true;
            localStorage.setItem('grace_low_stim_mode', 'true');
            applyLowStimVisual();
          }
          pushNeuroPrefs();
        };
      })(rulerSizeBtns[rb]);
    }

    if (window.graceNeuroAPI && window.graceNeuroAPI.getNeuroPrefs) {
      window.graceNeuroAPI.getNeuroPrefs().then(function (saved) {
        if (saved && typeof saved === 'object') {
          neuroPrefsState = Object.assign(neuroPrefsState, saved);
          lowStimMode = Boolean(neuroPrefsState.master);
          localStorage.setItem('grace_low_stim_mode', String(lowStimMode));
          applyLowStimVisual();
          renderNeuroSubpanel();
        }
      }).catch(function () { renderNeuroSubpanel(); });
    } else {
      renderNeuroSubpanel();
    }

    // GRACE_NEURO_SHORTCUT_SYNC
    if (window.graceNeuroAPI && window.graceNeuroAPI.onNeuroPrefsChanged) {
      window.graceNeuroAPI.onNeuroPrefsChanged(function (updated) {
        if (updated && typeof updated === 'object') {
          neuroPrefsState = Object.assign(neuroPrefsState, updated);
          lowStimMode = Boolean(neuroPrefsState.master);
          localStorage.setItem('grace_low_stim_mode', String(lowStimMode));
          applyLowStimVisual();
          renderNeuroSubpanel();
        }
      });
    }

    // === ANCORA DE INTENCAO VISIVEL FORA DO DRAWER + SYNC ===
    var INTENT_KEY = 'grace_tdah_intent';
    function readSavedIntent() {
      try { return (localStorage.getItem(INTENT_KEY) || '').trim(); } catch (_e) { return ''; }
    }
    function syncIntentUI(val) {
      var clean = typeof val === 'string' ? val.trim() : readSavedIntent();
      var inpEl = document.getElementById('grace-intent-input');
      if (inpEl && document.activeElement !== inpEl && inpEl.value.trim() !== clean) {
        inpEl.value = clean;
      }
      var chip = document.getElementById('grace-intent-chip');
      if (!clean) {
        if (chip) chip.remove();
        return;
      }
      if (!chip) {
        chip = document.createElement('button');
        chip.type = 'button';
        chip.id = 'grace-intent-chip';
        chip.className = 'grace-calm-btn';
        chip.style.maxWidth = '210px';
        chip.style.overflow = 'hidden';
        chip.style.textOverflow = 'ellipsis';
        chip.style.borderColor = 'rgba(197, 160, 89, 0.45)';
        chip.style.color = '#f3e5ab';
        chip.onclick = function () {
          setDrawerState(true);
          setTimeout(function () {
            var targetInp = document.getElementById('grace-intent-input');
            if (targetInp) targetInp.focus();
          }, 40);
        };
        var rc = document.getElementById('grace-neuro-right-cluster');
        if (rc && rc.parentElement) rc.parentElement.insertBefore(chip, rc);
      }
      chip.title = 'Intencao atual: ' + clean + ' (clique para editar)';
      chip.textContent = '\uD83E\uDDED ' + clean;
    }

    var intentInp = document.getElementById('grace-intent-input');
    var intentClr = document.getElementById('grace-intent-clear');
    if (intentInp) {
      intentInp.value = readSavedIntent();
      intentInp.addEventListener('input', function () {
        var trimmed = intentInp.value.trim();
        try {
          if (trimmed) localStorage.setItem(INTENT_KEY, trimmed);
          else localStorage.removeItem(INTENT_KEY);
        } catch (_e) {}
        syncIntentUI(trimmed);
      });
    }
    if (intentClr && intentInp) {
      intentClr.onclick = function () {
        intentInp.value = '';
        try { localStorage.removeItem(INTENT_KEY); } catch (_e) {}
        syncIntentUI('');
        intentInp.focus();
      };
    }
    if (!window.__graceIntentStorageBound) {
      window.__graceIntentStorageBound = true;
      window.addEventListener('storage', function (ev) {
        if (ev && ev.key === INTENT_KEY) {
          syncIntentUI((ev.newValue || '').trim());
        }
      });
    }
    syncIntentUI();

    function updateGentleTabAlert() {
      var box = document.getElementById('grace-tab-gentle-alert');
      if (!box) return;
      var tabsCount = document.querySelectorAll('.tab, .tab-item').length;
      if (tabsCount >= 7) {
        box.style.display = 'block';
        box.textContent = 'Pausa gentil: ' + tabsCount + ' abas abertas. Que tal fechar as que j\u00e1 concluiu para aliviar a mente?';
      } else {
        box.style.display = 'none';
      }
    }
    updateGentleTabAlert();
    setInterval(updateGentleTabAlert, 3000);

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawerOpen) setDrawerState(false);
    });

    // Segunda varredura caso algum script crie botoes extras tardiamente na barra
    setTimeout(function () {
      sweepRightItems();
      if (rightCluster.parentElement === navBar) navBar.appendChild(rightCluster);
      fixVisibleMojibake();
    }, 900);

    applyLowStimVisual();
    fixVisibleMojibake();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(organizeToolbar, 420); });
  } else {
    setTimeout(organizeToolbar, 420);
  }
})();
