(function () {
  if (window.__graceOmniboxLoaded) return;
  window.__graceOmniboxLoaded = true;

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

  function initOmnibox() {
    var urlInput = findUrlInput();
    var omniApi = window.graceOmniboxAPI;
    if (!urlInput || !omniApi) return;

    var style = document.createElement('style');
    style.textContent = [
      '#grace-omnibox-overlay { display:none; position:fixed; left:0; right:0; background:rgba(13,14,18,0.96); z-index:2147483647; padding:6px 16px 12px 16px; box-sizing:border-box; border-bottom:2px solid #c5a059; }',
      '#grace-omnibox-box { background:#1e2028; border:1px solid rgba(197,160,89,0.6); border-radius:10px; overflow:hidden; box-shadow:0 16px 36px rgba(0,0,0,0.8); max-width:980px; margin:0 auto; font-family:system-ui,-apple-system,sans-serif; }',
      '.grace-omni-item { display:flex; align-items:center; gap:10px; padding:8px 14px; font-size:13px; color:#e5e7eb; cursor:pointer; border-bottom:1px solid rgba(255,255,255,0.05); }',
      '.grace-omni-item:last-child { border-bottom:none; }',
      '.grace-omni-item:hover, .grace-omni-item.active { background:rgba(197,160,89,0.2); }',
      '.grace-omni-ico { width:20px; text-align:center; font-size:14px; flex-shrink:0; }',
      '.grace-omni-text { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
      '.grace-omni-title { color:#f3f4f6; font-weight:500; }',
      '.grace-omni-url { color:#60a5fa; font-size:12px; margin-left:6px; }',
      '.grace-omni-switch { background:rgba(96,165,250,0.18); color:#93c5fd; border:1px solid rgba(96,165,250,0.55); border-radius:6px; padding:3px 10px; font-size:11.5px; font-weight:600; cursor:pointer; flex-shrink:0; }',
      '.grace-omni-switch:hover { background:rgba(96,165,250,0.35); color:#ffffff; }',
      '.grace-omni-del { background:transparent; color:#9ca3af; border:none; font-size:15px; padding:2px 7px; border-radius:4px; cursor:pointer; opacity:0.35; }',
      '.grace-omni-item:hover .grace-omni-del { opacity:1; }',
      '.grace-omni-del:hover { background:rgba(239,68,68,0.28); color:#fca5a5; }'
    ].join('\n');
    document.head.appendChild(style);

    var overlay = document.createElement('div');
    overlay.id = 'grace-omnibox-overlay';
    var box = document.createElement('div');
    box.id = 'grace-omnibox-box';
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    var currentItems = [];
    var selectedIdx = -1;
    var lastTyped = '';
    var requestSeq = 0;

    function closeOmnibox() {
      overlay.style.display = 'none';
      box.innerHTML = '';
      currentItems = [];
      selectedIdx = -1;
      omniApi.setOffset(0);
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    function highlightText(text, query) {
      var safe = escapeHtml(text);
      var escapedQ = String(query || '').trim().replace(/[.*+?^()|[\]\\]/g, '\\$&');
      if (!escapedQ) return safe;
      try {
        return safe.replace(new RegExp('(' + escapedQ + ')', 'ig'), '<strong style="color:#fcd34d;font-weight:700;">$1</strong>');
      } catch (e) {
        return safe;
      }
    }

    function stripProto(u) {
      return String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
    }

    function runItem(item) {
      if (!item) return;
      closeOmnibox();
      if (item.type === 'tab') {
        omniApi.switchTab(item.tabId);
      } else if (item.url) {
        urlInput.value = item.url;
        omniApi.navigate(item.url);
      } else if (item.query) {
        urlInput.value = item.query;
        omniApi.navigate(item.query);
      }
      urlInput.blur();
    }

    function paintSelection() {
      var rows = box.querySelectorAll('.grace-omni-item');
      for (var i = 0; i < rows.length; i++) {
        if (i === selectedIdx) rows[i].classList.add('active');
        else rows[i].classList.remove('active');
      }
      if (selectedIdx >= 0 && currentItems[selectedIdx]) {
        var it = currentItems[selectedIdx];
        urlInput.value = it.url || it.query || lastTyped;
      }
    }

    function queryOmnibox(rawVal, allowInline) {
      var q = String(rawVal || '').trim();
      if (!q) {
        closeOmnibox();
        return;
      }
      var mySeq = ++requestSeq;
      omniApi.query(q).then(function (res) {
        if (mySeq !== requestSeq || document.activeElement !== urlInput) return;

        currentItems = [];
        box.innerHTML = '';

        (res.openTabs || []).forEach(function (t) {
          currentItems.push({ type: 'tab', tabId: t.id, title: t.title, url: t.url });
        });

        currentItems.push({ type: 'search', query: q, title: q + ' \u2014 Pesquisar no Grace Browser' });

        (res.bookmarks || []).forEach(function (b) {
          currentItems.push({ type: 'bookmark', title: b.title, url: b.url });
        });

        (res.history || []).forEach(function (h) {
          currentItems.push({ type: 'history', title: h.title, url: h.url });
        });

        (res.suggestions || []).forEach(function (s) {
          if (s.toLowerCase() !== q.toLowerCase()) {
            currentItems.push({ type: 'suggestion', query: s, title: s });
          }
        });

        if (currentItems.length === 0) {
          closeOmnibox();
          return;
        }

        // Autocompletar inline na propria barra de enderecos
        if (allowInline && q.length >= 2) {
          var matchUrl = currentItems.find(function (x) { return Boolean(x.url); });
          if (matchUrl) {
            var bare = stripProto(matchUrl.url);
            if (bare.toLowerCase().indexOf(q.toLowerCase()) === 0 && bare.length > q.length) {
              urlInput.value = bare;
              urlInput.setSelectionRange(q.length, bare.length);
            }
          }
        }

        currentItems.forEach(function (item, idx) {
          var row = document.createElement('div');
          row.className = 'grace-omni-item' + (idx === 0 ? ' active' : '');

          var icon = '\uD83D\uDD0D';
          if (item.type === 'tab') icon = '\uD83C\uDF10';
          else if (item.type === 'bookmark') icon = '\u2B50';
          else if (item.type === 'history') icon = '\uD83D\uDD58';

          var html = '<span class="grace-omni-ico">' + icon + '</span>';
          html += '<div class="grace-omni-text">';
          html += '<span class="grace-omni-title">' + highlightText(item.title, q) + '</span>';
          if (item.url) {
            html += '<span class="grace-omni-url"> \u2014 ' + highlightText(stripProto(item.url), q) + '</span>';
          }
          html += '</div>';

          if (item.type === 'tab') {
            html += '<button class="grace-omni-switch" type="button">\u2750 Mudar para esta guia</button>';
          } else if (item.type === 'history') {
            html += '<button class="grace-omni-del" type="button" title="Remover do hist\u00f3rico">\u00d7</button>';
          }

          row.innerHTML = html;

          row.addEventListener('mousedown', function (ev) {
            ev.preventDefault();
            if (ev.target && ev.target.classList.contains('grace-omni-del')) {
              omniApi.removeHistory(item.url).then(function () {
                queryOmnibox(lastTyped, false);
              });
              return;
            }
            runItem(item);
          });

          box.appendChild(row);
        });

        selectedIdx = 0;

        // Posicionar logo abaixo da barra de navegacao e empurrar a WebContentsView para nao cobrir a lista
        var rect = urlInput.getBoundingClientRect();
        var topPos = Math.max(82, Math.round(rect.bottom + 6));
        overlay.style.top = topPos + 'px';
        overlay.style.display = 'block';

        var bottomY = topPos + overlay.offsetHeight;
        var extraPx = Math.max(0, bottomY - 136);
        omniApi.setOffset(extraPx);
      });
    }

    urlInput.addEventListener('input', function (e) {
      var val = urlInput.value;
      lastTyped = val;
      var deleting = e && e.inputType && e.inputType.indexOf('delete') !== -1;
      queryOmnibox(val, !deleting);
    });

    urlInput.addEventListener('keydown', function (e) {
      if (overlay.style.display === 'block' && currentItems.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopImmediatePropagation();
          selectedIdx = (selectedIdx + 1) % currentItems.length;
          paintSelection();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopImmediatePropagation();
          selectedIdx = (selectedIdx - 1 + currentItems.length) % currentItems.length;
          paintSelection();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          closeOmnibox();
          return;
        }
        if (e.key === 'Enter' && selectedIdx >= 0 && currentItems[selectedIdx]) {
          e.preventDefault();
          e.stopImmediatePropagation();
          runItem(currentItems[selectedIdx]);
          return;
        }
      }
      if (e.key === 'Enter') {
        setTimeout(closeOmnibox, 40);
      }
    }, true);

    urlInput.addEventListener('blur', function () {
      setTimeout(closeOmnibox, 160);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(initOmnibox, 120); });
  } else {
    setTimeout(initOmnibox, 120);
  }
})();
