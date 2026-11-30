
window.addEventListener('DOMContentLoaded', function() {

  /* RUNTIME_UTF8_SANITIZER */
  document.querySelectorAll('[title], [placeholder]').forEach(function(el) {
    if (el.title) {
      el.title = el.title
        .replace(/dura.{1,6}o/gi, 'dura\u00e7\u00e3o')
        .replace(/r.{1,4}pido/gi, 'r\u00e1pido')
        .replace(/p.{1,4}gina/gi, 'p\u00e1gina')
        .replace(/t.{1,4}tulo/gi, 't\u00edtulo');
    }
    if (el.placeholder) {
      el.placeholder = el.placeholder
        .replace(/r.{1,4}pido/gi, 'r\u00e1pido')
        .replace(/t.{1,4}tulo/gi, 't\u00edtulo');
    }
  });

  document.querySelectorAll('[title]').forEach(function(el) {
    if (el.title && el.title.indexOf('Salvar login neste site') !== -1) {
      el.title = ' Cofre Criptografado (Windows DPAPI): Salvar login neste site';
    }
  });
  var api = window.graceAPI || window.electronAPI || window.api;

  // Esconder apenas o dropdown flutuante antigo de busca de abas sem tocar na .tab-bar
  document.querySelectorAll('input').forEach(function(inp) {
    if (inp.id !== 'grace-tab-search-input' && inp.placeholder && inp.placeholder.toLowerCase().indexOf('buscar abas') !== -1) {
      var drop = inp.closest('.tab-search-dropdown, #tab-search-dropdown, #tab-search-panel, .dropdown-menu');
      if (drop) drop.style.display = 'none';
      else inp.style.display = 'none';
    }
  });
var st = document.createElement('style');
  st.textContent = [
    'html, body { height: auto !important; min-height: 138px !important; overflow: visible !important; }',
    '.tab-bar, #tab-bar { display: flex !important; flex-shrink: 0 !important; min-height: 38px !important; visibility: visible !important; }',
    '.nav-bar, .bookmarks-bar { flex-shrink: 0 !important; }',
    '#grace-tab-search-bar { display:none; position:fixed; top:138px; left:0; right:0; align-items:center; gap:10px; background:#16181d; border-top:1px solid rgba(197,160,89,0.3); border-bottom:2px solid #c5a059; padding:6px 14px; height:44px; box-sizing:border-box; width:100%; z-index:999999; }',
    '#grace-tab-search-bar.open { display:flex !important; }',
    '#grace-tab-search-input { background:#0f1115; color:#f2efe9; border:1px solid #c5a059; border-radius:6px; padding:5px 12px; font-size:12px; width:260px; outline:none; }',
    '#grace-tab-search-results { display:flex; align-items:center; gap:8px; overflow-x:auto; flex:1; }',
    '.grace-tab-chip { display:inline-flex; align-items:center; gap:6px; background:#232730; color:#e5e7eb; border:1px solid rgba(255,255,255,0.15); border-radius:6px; padding:4px 10px; font-size:12px; cursor:pointer; white-space:nowrap; }',
    '.grace-tab-chip.active { border-color:#c5a059; background:rgba(197,160,89,0.22); color:#fff; font-weight:600; }',
    '.grace-sprint-chip { background:rgba(197,160,89,0.16); color:#fcd34d; border:1px solid rgba(197,160,89,0.45); border-radius:6px; padding:3px 8px; font-size:11px; font-weight:600; cursor:pointer; margin-left:4px; white-space:nowrap; }',
    '#grace-brain-parking-bar { display:none; position:fixed; top:138px; left:0; right:0; align-items:center; gap:10px; background:#14171f; border-bottom:2px solid #c5a059; padding:6px 14px; height:40px; box-sizing:border-box; width:100%; z-index:999998; }',
    '#grace-brain-parking-bar.open { display:flex !important; }',
    '#grace-brain-parking-input { flex:1; background:#0d0f13; color:#f2efe9; border:1px solid #c5a059; border-radius:6px; padding:5px 12px; font-size:12px; outline:none; }'
  ].join('\n');
  document.head.appendChild(st);

  // Barra de Busca de Abas (Setinha)
  var bar = document.createElement('div');
  bar.id = 'grace-tab-search-bar';
  bar.innerHTML = '<input id="grace-tab-search-input" type="text" placeholder="\uD83D\uDD0D Buscar abas por t\u00edtulo ou URL..." /><div id="grace-tab-search-results"></div><button id="grace-dup-current-btn" style="background:rgba(197,160,89,0.2);color:#fcd34d;border:1px solid #c5a059;border-radius:5px;padding:4px 10px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;">+ Duplicar Aba Atual</button><button id="grace-tab-search-close" style="background:transparent;color:#9ca3af;border:1px solid rgba(255,255,255,0.2);border-radius:5px;padding:3px 8px;cursor:pointer;">\u2715 Fechar</button>';
  document.body.appendChild(bar);

  var input = document.getElementById('grace-tab-search-input');
  var results = document.getElementById('grace-tab-search-results');
  var closeBtn = document.getElementById('grace-tab-search-close');
  var allTabs = [];
  var isOpen = false;

  function renderChips(qText) {
    var q = (qText || '').toLowerCase().trim();
    results.innerHTML = '';
    var filtered = allTabs.filter(function(t) {
      return !q || (t.title && t.title.toLowerCase().indexOf(q) !== -1) || (t.url && t.url.toLowerCase().indexOf(q) !== -1);
    });
    filtered.forEach(function(t) {
      var c = document.createElement('div');
      c.className = 'grace-tab-chip' + (t.active ? ' active' : '');
      c.textContent = (t.active ? '\u25CF ' : '') + (t.title || 'Nova Aba');
      c.onclick = function() {
        if (api && api.switchTab) api.switchTab(t.id);
        toggleSearchBar(false);
      };
      results.appendChild(c);
    });
  }

  function toggleSearchBar(force) {
    isOpen = typeof force === 'boolean' ? force : !isOpen;
    bar.classList.toggle('open', isOpen);
    if (api && api.setTabSearchOffset) api.setTabSearchOffset(isOpen);
    if (isOpen) {
      if (api && api.getTabs) {
        api.getTabs().then(function(t) { if (Array.isArray(t)) allTabs = t; renderChips(''); });
      } else {
        renderChips('');
      }
      input.value = '';
      setTimeout(function() { input.focus(); }, 40);
    }
  }

  closeBtn.onclick = function() { toggleSearchBar(false); };
  var dupBtn = document.getElementById('grace-dup-current-btn');
  if (dupBtn) {
    dupBtn.onclick = function() {
      var sapApi = window.graceSapBridge || api;
      if (sapApi && sapApi.duplicateTab) sapApi.duplicateTab();
      toggleSearchBar(false);
    };
  }

  /* CLEAN_ARROW_CLONE */
  setTimeout(function() {
    var tb = document.querySelector('.tab-bar');
    if (!tb) return;
    Array.from(tb.querySelectorAll('button, div, span')).forEach(function(el) {
      var prev = el.previousElementSibling;
      var txt = (el.textContent || '').trim();
      if ((prev && (prev.textContent || '').trim() === '+') || txt === '\u25BE' || txt === '\u25BC' || el.id.indexOf('search') !== -1) {
        if (el.id !== 'qa-env-badge' && !el.dataset.graceCloned) {
          el.dataset.graceCloned = '1';
          var clone = el.cloneNode(true);
          el.parentNode.replaceChild(clone, el);
          clone.onclick = function(ev) {
            ev.stopPropagation();
            ev.preventDefault();
            toggleSearchBar();
          };
        }
      }
    });
  }, 150);

  input.oninput = function() { renderChips(input.value); };
  input.onkeydown = function(e) { if (e.key === 'Escape') toggleSearchBar(false); };

  document.addEventListener('click', function(e) {
    var btn = e.target.closest('button, div, span');
    var tb = document.querySelector('.tab-bar');
    if (btn && tb && tb.contains(btn) && btn.id !== 'qa-env-badge') {
      var prev = btn.previousElementSibling;
      var txt = (btn.textContent || '').trim();
      if ((prev && (prev.textContent || '').trim() === '+') || txt === '\u25BE' || txt === '\u25BC' || btn.id.indexOf('search') !== -1) {
        e.stopPropagation();
        e.preventDefault();
        toggleSearchBar();
      }
    }
  }, true);

  if (api && api.onStateUpdated) {
    api.onStateUpdated(function(s) {
      if (s && Array.isArray(s.tabs)) {
        allTabs = s.tabs;
        if (isOpen) renderChips(input.value);
      }
    });
  }

  // Barra de Estacionamento de Pensamentos (Alt+P ou icone cerebro)
  var bBar = document.createElement('div');
  bBar.id = 'grace-brain-parking-bar';
  bBar.innerHTML = '<span style="color:#fbbf24;font-size:12px;font-weight:700;">\uD83E\uDDE0 Estacionar Pensamento:</span><input id="grace-brain-parking-input" type="text" placeholder="Digite um lembrete rapido e aperte Enter para salvar em Notas..." /><span id="grace-brain-ok" style="color:#34d399;font-size:12px;display:none;">\u2713 Salvo!</span>';
  document.body.appendChild(bBar);

  var bInp = document.getElementById('grace-brain-parking-input');
  var bOk = document.getElementById('grace-brain-ok');
  var bOpen = false;

  function toggleBrain(force) {
    bOpen = typeof force === 'boolean' ? force : !bOpen;
    bBar.classList.toggle('open', bOpen);
    if (api && api.setBrainBarOffset) api.setBrainBarOffset(bOpen);
    if (bOpen) setTimeout(function() { bInp.focus(); }, 40);
  }

  bInp.onkeydown = function(e) {
    if (e.key === 'Escape') toggleBrain(false);
    if (e.key === 'Enter' && bInp.value.trim()) {
      var entry = '\n ' + bInp.value.trim();
      localStorage.setItem('grace_quick_notes', (localStorage.getItem('grace_quick_notes') || '') + entry);
      bInp.value = '';
      bOk.style.display = 'inline';
      setTimeout(function() { bOk.style.display = 'none'; toggleBrain(false); }, 800);
    }
  };

  window.addEventListener('keydown', function(e) {
    if (e.altKey && (e.key === 'p' || e.key === 'P')) { e.preventDefault(); toggleBrain(); }
  });

  // Sprints Gamificados (Meta curta + Recompensa XP) e Botao Modo SAP
  var navBar = document.querySelector('.nav-bar') || document.body;
  var timerEl = Array.from(navBar.querySelectorAll('span, div, button')).find(function(el) { return /25:00|15:00/.test(el.textContent || ''); });
  var spTimer = null;
  var activeMins = 0;

  function playVictorySound() {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      [523.25, 659.25, 783.99, 1046.5].forEach(function(f, idx) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.frequency.setValueAtTime(f, ctx.currentTime + idx * 0.12);
        g.gain.setValueAtTime(0.14, ctx.currentTime + idx * 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.12 + 0.3);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + idx * 0.12);
        o.stop(ctx.currentTime + idx * 0.12 + 0.3);
      });
    } catch(e) {}
  }

  function runSprint(mins, xpReward, btnEl) {
    if (spTimer && activeMins === mins) {
      clearInterval(spTimer);
      spTimer = null;
      activeMins = 0;
      if (timerEl) timerEl.textContent = '25:00';
      btnEl.textContent = '\uD83C\uDFAF ' + mins + 'm (+' + xpReward + ' XP)';
      return;
    }
    if (spTimer) clearInterval(spTimer);
    activeMins = mins;
    var s = mins * 60;
    function show() {
      var m = String(Math.floor(s / 60)).padStart(2, '0');
      var r = String(s % 60).padStart(2, '0');
      if (timerEl) {
        timerEl.textContent = '\uD83D\uDD25 Foco: ' + m + ':' + r;
        timerEl.style.color = '#fbbf24';
      }
    }
    show();
    spTimer = setInterval(function() {
      s--;
      if (s <= 0) {
        clearInterval(spTimer);
        spTimer = null;
        activeMins = 0;
        var totalXp = Number(localStorage.getItem('grace_sap_xp') || 0) + xpReward;
        localStorage.setItem('grace_sap_xp', String(totalXp));
        if (timerEl) {
          timerEl.textContent = '\uD83C\uDFC6 +' + xpReward + ' XP (' + totalXp + ' XP)';
          timerEl.style.color = '#34d399';
        }
        playVictorySound();
      } else {
        show();
      }
    }, 1000);
  }

  var b4 = document.createElement('button');
  b4.className = 'grace-sprint-chip';
  b4.textContent = '\uD83C\uDFAF 4m (+25 XP)';
  b4.title = 'Meta curta de 4 minutos (tamanho de 1 musica) para destravar o estudo sem cansaco mental. Clique novamente para cancelar.';
  b4.onclick = function() { runSprint(4, 25, b4); };

  var b7 = document.createElement('button');
  b7.className = 'grace-sprint-chip';
  b7.textContent = '\uD83C\uDFAF 7m (+50 XP)';
  b7.title = 'Meta de 7 minutos (tamanho de 1 licao curta SAP como a de 7 min da sua tela) valendo +50 XP!';
  b7.onclick = function() { runSprint(7, 50, b7); };

  var bSap = document.createElement('button');
  bSap.className = 'grace-sprint-chip';
  bSap.style.cssText = 'background:rgba(37,99,235,0.28);color:#93c5fd;border-color:#3b82f6;font-size:12px;padding:4px 10px;';
  bSap.textContent = '\uD83C\uDF93 Modo SAP (Traduzir Aula)';
  bSap.title = 'Transforma a aula em cartoes curtos traduzidos para PT-BR mantendo os termos da SAP em ingles!';
  bSap.onclick = async function() {
    var sapApi = window.graceSapBridge || api;
    bSap.textContent = '\u23F3 Ativando Modo SAP...';
    try {
      if (sapApi && sapApi.toggleSapStudyMode) {
        var r = await sapApi.toggleSapStudyMode();
        if (r && r.active) {
          bSap.textContent = '\u2705 Modo SAP (' + r.count + ' blocos)';
          bSap.style.background = 'rgba(16,185,129,0.28)';
          bSap.style.borderColor = '#10b981';
          bSap.style.color = '#34d399';
        } else {
          bSap.textContent = '\uD83C\uDF93 Modo SAP (Traduzir Aula)';
          bSap.style.background = 'rgba(37,99,235,0.28)';
          bSap.style.borderColor = '#3b82f6';
          bSap.style.color = '#93c5fd';
        }
      }
    } catch (err) {
      bSap.textContent = '\uD83C\uDF93 Modo SAP (Traduzir Aula)';
    }
  };

  if (timerEl && timerEl.parentNode) {
    timerEl.parentNode.insertBefore(b4, timerEl.nextSibling);
    timerEl.parentNode.insertBefore(b7, b4.nextSibling);
  }
  var readBtn = Array.from(navBar.querySelectorAll('button, span, div')).find(function(el) { return (el.textContent || '').indexOf('Leitura') !== -1; });
  if (readBtn && readBtn.parentNode) {
    readBtn.parentNode.insertBefore(bSap, readBtn);
  }

  // Botao Guia Anonima (Ctrl+Shift+N) e diferenciacao visual de abas anonimas
  var bIncog = document.createElement('button');
  bIncog.id = 'grace-incognito-btn';
  bIncog.className = 'grace-sprint-chip';
  bIncog.style.cssText = 'background:rgba(147,51,234,0.22);color:#e9d5ff;border-color:#a855f7;font-size:11.5px;padding:4px 9px;';
  bIncog.textContent = '\uD83D\uDD76\uFE0F An\u00f4nima';
  bIncog.title = 'Abrir Nova Guia An\u00f4nima (Ctrl+Shift+N) - Sem hist\u00f3rico ou cookies salvos';
  bIncog.onclick = function() {
    var sapApi = window.graceSapBridge || api;
    if (sapApi && sapApi.createIncognitoTab) sapApi.createIncognitoTab();
  };

  if (readBtn && readBtn.parentNode) {
    readBtn.parentNode.insertBefore(bIncog, readBtn.nextSibling);
  } else {
    navBar.appendChild(bIncog);
  }

  window.addEventListener('keydown', function(e) {
    if (e.ctrlKey && e.shiftKey && (e.key === 'N' || e.key === 'n')) {
      e.preventDefault();
      var sapApi = window.graceSapBridge || api;
      if (sapApi && sapApi.createIncognitoTab) sapApi.createIncognitoTab();
    }
  });

  // Destacar abas anonimas com borda roxa e icone 🕶️
  if (api && api.onStateUpdated) {
    api.onStateUpdated(function(st) {
      if (!st || !Array.isArray(st.tabs)) return;
      setTimeout(function() {
        var tabEls = document.querySelectorAll('.tab');
        st.tabs.forEach(function(t, idx) {
          var el = tabEls[idx];
          if (el && t.incognito) {
            el.style.borderColor = '#a855f7';
            el.style.background = t.active ? 'rgba(147, 51, 234, 0.28)' : 'rgba(88, 28, 135, 0.18)';
            var titleSpan = el.querySelector('.tab-title') || el;
            if (titleSpan && titleSpan.textContent.indexOf('\uD83D\uDD76') === -1) {
              titleSpan.textContent = '\uD83D\uDD76\uFE0F ' + titleSpan.textContent;
            }
          }
        });
      }, 30);
    });
  }

});
