let tabs = [];
    let activeTabId = null;
    let isFocusMode = false;
    let bookmarks = [];

    const tabBar = document.getElementById('tabBar');
    const newTabBtn = document.getElementById('newTabBtn');
    const addressInput = document.getElementById('addressInput');
    const backBtn = document.getElementById('backBtn');
    const forwardBtn = document.getElementById('forwardBtn');
    const reloadBtn = document.getElementById('reloadBtn');
    const bookmarksBar = document.getElementById('bookmarksBar');
    const navBar = document.getElementById('navBar');

    function escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // === SINCRONIZAÇÃO DE OFFSET DA WEBCONTENTSVIEW ===
    // CORREÇÃO MODO FOCO: y NUNCA pode ser 0 - sempre mantém tab-bar + nav-bar visíveis
    function syncViewOffset() {
      requestAnimationFrame(() => {
        const tabBarEl = document.querySelector('.tab-bar');
        const navBarEl = document.querySelector('.nav-bar');
        const bookmarksBarEl = document.querySelector('.bookmarks-bar');
        let totalHeight = 0;
        // Tab bar SEMPRE conta (nunca some no modo foco)
        if (tabBarEl) totalHeight += tabBarEl.offsetHeight;
        // Nav bar SEMPRE conta (nunca some no modo foco)
        if (navBarEl) totalHeight += navBarEl.offsetHeight;
        // Bookmarks bar só conta se NÃO estiver hidden
        if (bookmarksBarEl && !bookmarksBarEl.classList.contains('hidden')) {
          totalHeight += bookmarksBarEl.offsetHeight;
        }
        // Garantir mínimo seguro para nunca cobrir as barras
        if (totalHeight < 70) totalHeight = 70;
        if (window.ninja.updateViewOffset) {
          window.ninja.updateViewOffset(totalHeight, isFocusMode);
        }
      });
    }

    const resizeObserver = new ResizeObserver(() => syncViewOffset());
    resizeObserver.observe(document.querySelector('.app-shell'));

    // === APPLY STATE - Função única de sincronização de UI ===
    // Recebe { tabs, activeTabId, url, bookmarks } do main process via state-updated
    function applyState(state) {
      if (!state) return;

      // Suportar tanto objeto completo quanto array legado
      const stateTabs = Array.isArray(state) ? state : state.tabs;
      const stateUrl = Array.isArray(state) ? '' : (state.url || '');
      const stateBookmarks = Array.isArray(state) ? null : state.bookmarks;

      if (stateTabs && Array.isArray(stateTabs)) {
        tabs = stateTabs;
        const active = tabs.find(t => t.active);
        activeTabId = active ? active.id : null;

        // Limpar apenas elementos .tab existentes, PRESERVANDO o #newTabBtn
        tabBar.querySelectorAll('.tab').forEach(el => el.remove());

        for (const tab of tabs) {
          const el = document.createElement('div');
          el.className = 'tab' + (tab.active ? ' active' : '');
          el.dataset.id = tab.id;
          el.setAttribute('role', 'tab');
          el.setAttribute('aria-selected', tab.active ? 'true' : 'false');
          el.setAttribute('tabindex', tab.active ? '0' : '-1');
          const faviconHtml = tab.favicon
            ? `<img src="${escapeHtml(tab.favicon)}" class="icon-svg" style="object-fit:contain" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='block'"><svg class="icon-svg" viewBox="0 0 24 24" style="flex-shrink:0;display:none"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/></svg>`
            : `<svg class="icon-svg" viewBox="0 0 24 24" style="flex-shrink:0"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/></svg>`;
          el.innerHTML = `
            ${faviconHtml}
            <span class="tab-title">${escapeHtml(tab.title || 'Nova Aba')}</span>
            <span class="tab-close" data-close="${tab.id}" role="button" aria-label="Fechar aba ${escapeHtml(tab.title || 'Nova Aba')}">&times;</span>
          `;
          tabBar.insertBefore(el, newTabBtn);
        }

        // Atualizar barra de endereços com URL limpa do estado
        addressInput.value = stateUrl;
      }

      // Atualizar favoritos se fornecidos
      if (stateBookmarks && Array.isArray(stateBookmarks)) {
        bookmarks = stateBookmarks;
        renderBookmarksFromData(bookmarks);
      }
    }

    // === RENDERIZAÇÃO DE FAVORITOS A PARTIR DE DADOS (com menu "Mais" para overflow) ===
    const MAX_VISIBLE_BOOKMARKS = 7;
    let overflowMenuEl = null;

    function closeOverflowMenu() {
      if (overflowMenuEl) { overflowMenuEl.remove(); overflowMenuEl = null; }
    }

    function showOverflowMenu(extras, anchorEl) {
      closeOverflowMenu();
      overflowMenuEl = document.createElement('div');
      overflowMenuEl.className = 'bookmarks-overflow-menu';
      const rect = anchorEl.getBoundingClientRect();
      overflowMenuEl.style.left = rect.left + 'px';
      overflowMenuEl.style.top = (rect.bottom + 4) + 'px';

      for (const bm of extras) {
        const item = document.createElement('div');
        item.className = 'bookmarks-overflow-item';
        item.innerHTML = `<svg class="icon-svg" viewBox="0 0 24 24" style="width:12px;height:12px;flex-shrink:0;color:var(--accent-gold)"><path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z"/></svg><span>${escapeHtml(bm.title)}</span>`;
        item.addEventListener('click', () => {
          if (activeTabId !== null) window.ninja.navigate(activeTabId, bm.url);
          closeOverflowMenu();
        });
        item.addEventListener('auxclick', (e) => {
          if (e.button === 1) { window.ninja.createTab().then(s => { window.ninja.navigate(s.tabs[s.tabs.length-1].id, bm.url); }); closeOverflowMenu(); }
        });
        item.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          if (confirm(`Remover "${bm.title}"?`)) window.ninja.removeBookmark(bm.id);
          closeOverflowMenu();
        });
        overflowMenuEl.appendChild(item);
      }
      document.body.appendChild(overflowMenuEl);
      // Fechar ao clicar fora
      setTimeout(() => document.addEventListener('click', closeOverflowMenu, { once: true }), 50);
    }

    function renderBookmarksFromData(bms) {
      // Remover elementos dinâmicos anteriores
      bookmarksBar.querySelectorAll('.bookmark-item[data-id]').forEach(el => el.remove());
      bookmarksBar.querySelectorAll('.bookmarks-more-btn').forEach(el => el.remove());
      closeOverflowMenu();

      if (!bms || bms.length === 0) return;

      // Remover favoritos estáticos (sem data-id) pois temos dados reais
      bookmarksBar.querySelectorAll('.bookmark-item:not([data-id])').forEach(el => el.remove());

      // Renderizar apenas os primeiros N favoritos visíveis
      const visible = bms.slice(0, MAX_VISIBLE_BOOKMARKS);
      const extras = bms.slice(MAX_VISIBLE_BOOKMARKS);

      for (const bm of visible) {
        const el = document.createElement('div');
        el.className = 'bookmark-item';
        el.dataset.id = bm.id;
        el.dataset.url = bm.url;
        // Extrair domínio para favicon colorido real
        let faviconSrc = '';
        try {
          const domain = new URL(bm.url).hostname.replace(/^www\./, '');
          faviconSrc = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
        } catch {}
        el.innerHTML = faviconSrc ? `
          <img class="bookmark-favicon" src="${faviconSrc}" alt="">
          <span class="bookmark-title">${escapeHtml(bm.title)}</span>
          <span class="bookmark-remove" data-remove="${bm.id}">&times;</span>
        ` : `
          <svg class="icon-svg" viewBox="0 0 24 24" style="flex-shrink:0;color:var(--accent-gold)"><path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z"/></svg>
          <span class="bookmark-title">${escapeHtml(bm.title)}</span>
          <span class="bookmark-remove" data-remove="${bm.id}">&times;</span>
        `;
        el.addEventListener('click', (e) => {
          if (e.target.dataset.remove) {
            window.ninja.removeBookmark(parseInt(e.target.dataset.remove));
          } else if (activeTabId !== null) {
            window.ninja.navigate(activeTabId, bm.url);
          }
        });
        // Inserir antes do botão Importar Brave
        const importBtn = bookmarksBar.querySelector('#importBraveBtn');
        if (importBtn) bookmarksBar.insertBefore(el, importBtn);
        else bookmarksBar.appendChild(el);
      }

      // Botão "Mais" (N) se houver extras
      if (extras.length > 0) {
        const moreBtn = document.createElement('div');
        moreBtn.className = 'bookmarks-more-btn';
        moreBtn.textContent = `… Mais (${extras.length})`;
        moreBtn.title = `${extras.length} favoritos adicionais`;
        moreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          showOverflowMenu(extras, moreBtn);
        });
        const importBtn = bookmarksBar.querySelector('#importBraveBtn');
        if (importBtn) bookmarksBar.insertBefore(moreBtn, importBtn);
        else bookmarksBar.appendChild(moreBtn);
      }

      syncViewOffset();
    }

    // === LISTENER PRINCIPAL DE ESTADO UNIFICADO ===
    if (window.ninja.onStateUpdated) {
      window.ninja.onStateUpdated((state) => applyState(state));
    }

    // === EVENT LISTENERS - ABAS E NAVEGAÇÃO ===
    newTabBtn.addEventListener('click', async () => {
      const state = await window.ninja.createTab();
      applyState(state);
    });

    // Delegação de eventos na tab-bar
    tabBar.addEventListener('pointerdown', (e) => {
      const closeBtn = e.target.closest('.tab-close');
      if (closeBtn) {
        e.preventDefault();
        e.stopPropagation();
        const id = Number(closeBtn.dataset.close);
        if (!isNaN(id)) {
          window.ninja.closeTab(id).then(state => applyState(state));
        }
        return;
      }
      const tabEl = e.target.closest('.tab');
      if (tabEl && !e.target.closest('.tab-close')) {
        const id = Number(tabEl.dataset.id);
        if (!isNaN(id)) {
          window.ninja.switchTab(id).then(state => applyState(state));
        }
      }
    });

    // Menu de contexto nas abas (clique direito)
    tabBar.addEventListener('contextmenu', (e) => {
      const tabEl = e.target.closest('.tab');
      if (!tabEl) return;
      e.preventDefault();
      const tabId = Number(tabEl.dataset.id);
      if (isNaN(tabId)) return;
      // Enviar evento para main.js mostrar menu nativo
      window.ninja.showTabContextMenu(tabId);
    });

    addressInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && activeTabId !== null) {
        window.ninja.navigate(activeTabId, addressInput.value.trim()).then(state => applyState(state));
        addressInput.blur();
      }
      if (e.key === 'Escape') addressInput.blur();
    });

    addressInput.addEventListener('focus', () => addressInput.select());

    backBtn.addEventListener('click', () => {
      if (activeTabId !== null) window.ninja.goBack(activeTabId);
    });
    forwardBtn.addEventListener('click', () => {
      if (activeTabId !== null) window.ninja.goForward(activeTabId);
    });
    reloadBtn.addEventListener('click', () => {
      if (activeTabId !== null) window.ninja.reload(activeTabId);
    });

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === 't') { e.preventDefault(); newTabBtn.click(); }
      if (e.ctrlKey && e.key === 'w') { e.preventDefault(); if (activeTabId !== null) window.ninja.closeTab(activeTabId).then(state => applyState(state)); }
      if (e.ctrlKey && e.key === 'l') { e.preventDefault(); addressInput.focus(); }
    });

    if (window.ninja.onFocusAddressBar) {
      window.ninja.onFocusAddressBar(() => {
        addressInput.focus();
        addressInput.select();
      });
    }

    // === AUTO-FOCUS AUTOMÁTICO NA BARRA DE ENDEREÇOS (estilo Brave) ===
    // Listener exposto via preload.js contextBridge
    if (window.ninja && window.ninja.onFocusUrlBar) {
      window.ninja.onFocusUrlBar(() => {
        setTimeout(() => {
          addressInput.value = '';
          addressInput.focus();
          addressInput.select();
        }, 60);
      });
    }

    // === FAVORITOS ===
    const addBookmarkBtn = document.getElementById('addBookmarkBtn');

    // Clique em favoritos estáticos (sem data-id)
    bookmarksBar.addEventListener('click', (e) => {
      const staticBm = e.target.closest('.bookmark-item:not([data-id])');
      if (staticBm && staticBm.dataset.url && activeTabId !== null) {
        window.ninja.navigate(activeTabId, staticBm.dataset.url);
      }
    });

    addBookmarkBtn.addEventListener('click', async () => {
      if (activeTabId === null) return;
      const activeTab = tabs.find(t => t.id === activeTabId);
      if (activeTab && activeTab.url) {
        await window.ninja.addBookmark({ title: activeTab.title || activeTab.url, url: activeTab.url });
      }
    });

    // === FOCO / HISTÓRICO ===
    const focusModeBtn = document.getElementById('focusModeBtn');
    const historyPanel = document.getElementById('historyPanel');
    const historyToggleBtn = document.getElementById('historyToggleBtn');
    const closeHistoryBtn = document.getElementById('closeHistoryBtn');
    const historySearchInput = document.getElementById('historySearchInput');
    const historyList = document.getElementById('historyList');
    const clearHistoryBtn = document.getElementById('clearHistoryBtn');

    function toggleHistoryPanel() {
      // BUG FIX: Fechar painel de Notas se estiver aberto antes de alternar Histórico
      if (notebookPanel.classList.contains('open')) {
        notebookPanel.classList.remove('open');
        notebookBtn.classList.remove('active');
      }
      const isOpen = historyPanel.classList.toggle('open');
      historyToggleBtn.classList.toggle('active', isOpen);
      if (window.ninja.setSidePanelWidth) {
        window.ninja.setSidePanelWidth(isOpen ? 320 : 0);
      }
      if (isOpen) loadHistory();
    }

    async function loadHistory(query = '') {
      let items;
      if (query) items = await window.ninja.searchHistory(query);
      else items = await window.ninja.getHistory();
      renderHistoryItems(items);
    }

    function renderHistoryItems(items) {
      historyList.innerHTML = '';
      if (items.length === 0) {
        historyList.innerHTML = '<div style="padding:var(--space-md);color:var(--text-disabled);text-align:center">Nenhum item no histórico</div>';
        return;
      }
      for (const item of items.slice(0, 100)) {
        const el = document.createElement('div');
        el.className = 'history-item';
        const time = new Date(item.timestamp);
        const timeStr = `${time.getHours().toString().padStart(2,'0')}:${time.getMinutes().toString().padStart(2,'0')}`;
        el.innerHTML = `
          <span class="history-item-title">${escapeHtml(item.title)}</span>
          <span class="history-item-url">${escapeHtml(item.url)}</span>
          <span class="history-item-time">${timeStr}</span>
        `;
        el.addEventListener('click', () => {
          if (activeTabId !== null) {
            window.ninja.navigate(activeTabId, item.url);
            historyPanel.classList.remove('open');
          }
        });
        historyList.appendChild(el);
      }
    }

    historyToggleBtn.addEventListener('click', toggleHistoryPanel);
    closeHistoryBtn.addEventListener('click', () => {
      historyPanel.classList.remove('open');
      historyToggleBtn.classList.remove('active');
      if (window.ninja.setSidePanelWidth) window.ninja.setSidePanelWidth(0);
    });
    clearHistoryBtn.addEventListener('click', async () => {
      await window.ninja.clearHistory();
      loadHistory();
    });

    let historySearchTimeout;
    historySearchInput.addEventListener('input', (e) => {
      clearTimeout(historySearchTimeout);
      historySearchTimeout = setTimeout(() => loadHistory(e.target.value), 300);
    });

    // === MODO HIPERFOCO - CORRIGIDO: mantém tab-bar e nav-bar visíveis ===
    function toggleFocusMode() {
      isFocusMode = !isFocusMode;
      focusModeBtn.classList.toggle('active', isFocusMode);
      if (isFocusMode) {
        // Ocultar APENAS bookmarks-bar, manter tab-bar e nav-bar visíveis
        bookmarksBar.classList.add('hidden');
      } else {
        bookmarksBar.classList.remove('hidden');
      }
      // Recalcular offset - tab-bar + nav-bar continuam contando
      syncViewOffset();
    }

    focusModeBtn.addEventListener('click', toggleFocusMode);

    // Esc sai do modo foco
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isFocusMode) {
        toggleFocusMode();
      }
    });

    // === TIMER DE HIPERFOCO COMPACTO ESTILO APPLE ===
    const timerPresetBtn = document.getElementById('timerPresetBtn');
    const timerMainBtn = document.getElementById('timerMainBtn');
    const timerDisplay = document.getElementById('timerDisplay');
    const timerResetBtn = document.getElementById('timerResetBtn');

    const TIMER_PRESETS = [15, 25, 45]; // minutos
    let timerPresetIndex = 1; // começa em 25m
    let timerInterval = null;
    let timerSeconds = 25 * 60;
    let timerRunning = false;
    let timerPaused = false;

    function formatTimer(s) {
      const m = Math.floor(s / 60);
      const sec = s % 60;
      return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }

    function updateTimerUI() {
      timerDisplay.textContent = formatTimer(timerSeconds);
      timerPresetBtn.textContent = `${TIMER_PRESETS[timerPresetIndex]}m`;
      timerMainBtn.classList.toggle('running', timerRunning && !timerPaused);
      timerMainBtn.classList.toggle('paused', timerPaused);
    }

    function startTimer() {
      if (timerRunning && !timerPaused) return;
      if (!timerPaused) {
        timerSeconds = TIMER_PRESETS[timerPresetIndex] * 60;
      }
      timerRunning = true;
      timerPaused = false;
      updateTimerUI();
      timerInterval = setInterval(() => {
        timerSeconds--;
        updateTimerUI();
        if (timerSeconds <= 0) {
          clearInterval(timerInterval);
          timerInterval = null;
          timerRunning = false;
          timerPaused = false;
          timerMainBtn.classList.remove('running', 'paused');
          timerDisplay.textContent = formatTimer(TIMER_PRESETS[timerPresetIndex] * 60);
        }
      }, 1000);
    }

    function pauseTimer() {
      if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
        timerPaused = true;
        updateTimerUI();
      }
    }

    function resetTimer() {
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      timerRunning = false;
      timerPaused = false;
      timerSeconds = TIMER_PRESETS[timerPresetIndex] * 60;
      updateTimerUI();
    }

    // Botão preset: alterna 15m -> 25m -> 45m (apenas quando parado)
    timerPresetBtn.addEventListener('click', () => {
      if (timerRunning) return; // Não mudar enquanto roda
      timerPresetIndex = (timerPresetIndex + 1) % TIMER_PRESETS.length;
      timerSeconds = TIMER_PRESETS[timerPresetIndex] * 60;
      updateTimerUI();
    });

    // Função para iniciar timer com duração customizada (usada pelo botão "5 Min" do newtab)
    function startTimerWithMinutes(minutes) {
      if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
      timerSeconds = minutes * 60;
      timerRunning = true;
      timerPaused = false;
      updateTimerUI();
      timerInterval = setInterval(() => {
        if (timerSeconds <= 0) {
          clearInterval(timerInterval);
          timerInterval = null;
          timerRunning = false;
          timerPaused = false;
          updateTimerUI();
          // Notificar conclusão
          try { new Notification('Grace Browser', { body: '✅ Timer de ' + minutes + ' min concluído!' }); } catch {}
          return;
        }
        timerSeconds--;
        updateTimerUI();
      }, 1000);
    }

    // Botão principal: inicia/pausa
    timerMainBtn.addEventListener('click', () => {
      if (timerRunning && !timerPaused) {
        pauseTimer();
      } else {
        startTimer();
      }
    });

    // Botão reset: reseta para o início
    timerResetBtn.addEventListener('click', () => {
      resetTimer();
    });

    // === MODO LEITURA PEMBERLEY ===
    const readerModeBtn = document.getElementById('readerModeBtn');
    let readerModeActive = false;

    const READER_CSS = `
      body, article, main, .post, .entry, .content {
        background: #161512 !important; color: #F2EFE9 !important;
        font-family: Georgia, 'Times New Roman', serif !important;
        line-height: 1.8 !important; max-width: 720px !important;
        margin: 0 auto !important; padding: 2rem !important;
      }
      img { opacity: 1 !important; visibility: visible !important; display: block !important; max-width: 100% !important; height: auto !important; border-radius: 8px !important; margin: 1em 0 !important; }
      video, iframe, aside, nav, .sidebar, .ad, .advertisement, .social-share { display: none !important; }
      h1, h2, h3 { color: #C5A059 !important; font-weight: normal !important; }
      a { color: #6E8F80 !important; text-decoration: underline !important; }
      p { margin-bottom: 1.2em !important; font-size: 18px !important; }
    `;

    function showReaderModeToast(message) {
      let toast = document.getElementById('readerModeToast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'readerModeToast';
        toast.style.cssText = 'position:fixed;top:50px;left:50%;transform:translateX(-50%);padding:10px 24px;border-radius:20px;background:rgba(26,22,36,0.95);border:1px solid rgba(197,160,89,0.3);color:#C5A059;font-size:13px;font-family:Georgia,serif;z-index:99999;opacity:0;transition:opacity 0.3s ease;pointer-events:none;text-align:center;max-width:480px;backdrop-filter:blur(12px);';
        document.body.appendChild(toast);
      }
      toast.textContent = message;
      toast.classList.add('visible');
      toast.style.opacity = '1';
      setTimeout(() => { toast.style.opacity = '0'; }, 3500);
    }

    async function toggleReaderMode() {
      try {
        const currentTabs = await window.ninja.getTabs();
        const activeTab = currentTabs.find(t => t.active);
        if (activeTab) {
          // Detectar se a aba ativa é newtab (Dashboard) ou página interna
          const isNewTab = !activeTab.url || activeTab.url === '' ||
            activeTab.url.includes('newtab.html') || activeTab.url === 'grace://newtab' ||
            activeTab.url.startsWith('file://');
          if (isNewTab) {
            // NÃO ativar modo leitura na Nova Aba - mostrar aviso elegante
            if (!readerModeActive) {
              showReaderModeToast('⚠️ Abra um artigo, capítulo da Bíblia ou texto na web para ativar o Modo Leitura Sépia!');
            }
            // Manter botão desmarcado
            readerModeBtn.classList.remove('active');
            return;
          }
          // Site externo: alternar modo leitura sépia
          readerModeActive = !readerModeActive;
          readerModeBtn.classList.toggle('active', readerModeActive);
          if (window.ninja.setReaderMode) {
            await window.ninja.setReaderMode(activeTab.id, readerModeActive ? READER_CSS : '');
          }
        }
      } catch (e) { console.warn('Reader mode toggle failed:', e); }
    }

    readerModeBtn.addEventListener('click', toggleReaderMode);

    // === BARRA DE LEITURA EM VOZ ALTA (TTS) - Web Speech API pt-BR ===
    const ttsBar = document.getElementById('ttsBar');
    const ttsPlayPauseBtn = document.getElementById('ttsPlayPauseBtn');
    const ttsStopBtn = document.getElementById('ttsStopBtn');
    const ttsSpeedSelect = document.getElementById('ttsSpeedSelect');
    let ttsUtterance = null;
    let ttsPaused = false;

    function showTtsBar() { ttsBar.classList.add('active'); }
    function hideTtsBar() { ttsBar.classList.remove('active'); window.speechSynthesis.cancel(); ttsPaused = false; ttsPlayPauseBtn.textContent = '▶'; }

    function speakText(text) {
      window.speechSynthesis.cancel();
      ttsUtterance = new SpeechSynthesisUtterance(text);
      ttsUtterance.lang = 'pt-BR';
      ttsUtterance.rate = parseFloat(ttsSpeedSelect.value);
      ttsUtterance.onend = () => { hideTtsBar(); };
      ttsUtterance.onerror = () => { hideTtsBar(); };
      window.speechSynthesis.speak(ttsUtterance);
      ttsPaused = false;
      ttsPlayPauseBtn.textContent = '⏸';
      showTtsBar();
    }

    ttsPlayPauseBtn.addEventListener('click', () => {
      if (!window.speechSynthesis.speaking && !ttsPaused) return;
      if (ttsPaused) {
        window.speechSynthesis.resume();
        ttsPaused = false;
        ttsPlayPauseBtn.textContent = '⏸';
      } else {
        window.speechSynthesis.pause();
        ttsPaused = true;
        ttsPlayPauseBtn.textContent = '▶';
      }
    });
    ttsStopBtn.addEventListener('click', hideTtsBar);
    ttsSpeedSelect.addEventListener('change', () => {
      if (window.speechSynthesis.speaking) {
        // Reiniciar com nova velocidade não é suportado nativamente; apenas atualiza para próxima utterance
        ttsUtterance.rate = parseFloat(ttsSpeedSelect.value);
      }
    });

    // === TELA DIVIDIDA (Split View) ===
    const splitViewBtn = document.getElementById('splitViewBtn');
    let splitViewActive = false;

    async function toggleSplitView() {
      if (!window.ninja) return;
      splitViewActive = !splitViewActive;
      splitViewBtn.classList.toggle('split-active', splitViewActive);
      try {
        await window.ninja.setSplitView(splitViewActive);
      } catch (e) { console.warn('Split view toggle failed:', e); }
    }
    splitViewBtn.addEventListener('click', toggleSplitView);

    // === MODAL DE BUSCA DE ABAS (Ctrl+Shift+A) ===
    const tabSearchModal = document.getElementById('tabSearchModal');
    const tabSearchInput = document.getElementById('tabSearchInput');
    const tabSearchResults = document.getElementById('tabSearchResults');
    const tabSearchBtn = document.getElementById('tabSearchBtn');
    let tabSearchSelectedIdx = -1;
    let tabSearchItems = [];

    function openTabSearch() {
      tabSearchModal.classList.add('open');
      tabSearchInput.value = '';
      tabSearchInput.focus();
      filterTabSearch('');
    }
    function closeTabSearch() {
      tabSearchModal.classList.remove('open');
      tabSearchSelectedIdx = -1;
    }

    async function filterTabSearch(query) {
      if (!window.ninja) return;
      const tabs = await window.ninja.getTabs();
      const q = query.toLowerCase().trim();
      tabSearchItems = q ? tabs.filter(t =>
        (t.title || '').toLowerCase().includes(q) ||
        (t.url || '').toLowerCase().includes(q)
      ) : tabs;
      tabSearchSelectedIdx = Math.min(tabSearchSelectedIdx, tabSearchItems.length - 1);
      renderTabSearchResults();
    }

    function renderTabSearchResults() {
      tabSearchResults.innerHTML = '';
      tabSearchItems.forEach((tab, idx) => {
        const el = document.createElement('div');
        el.className = 'tab-search-item' + (idx === tabSearchSelectedIdx ? ' selected' : '');
        el.innerHTML = `<span class="tab-search-item-title">${escapeHtml(tab.title || 'Nova Aba')}</span><span class="tab-search-item-url">${escapeHtml(tab.url || '')}</span>`;
        el.addEventListener('click', () => {
          window.ninja.switchTab(tab.id).then(s => applyState(s));
          closeTabSearch();
        });
        tabSearchResults.appendChild(el);
      });
    }

    tabSearchBtn.addEventListener('click', openTabSearch);
    tabSearchInput.addEventListener('input', (e) => filterTabSearch(e.target.value));
    tabSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        tabSearchSelectedIdx = Math.min(tabSearchSelectedIdx + 1, tabSearchItems.length - 1);
        renderTabSearchResults();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        tabSearchSelectedIdx = Math.max(tabSearchSelectedIdx - 1, 0);
        renderTabSearchResults();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (tabSearchItems[tabSearchSelectedIdx]) {
          window.ninja.switchTab(tabSearchItems[tabSearchSelectedIdx].id).then(s => applyState(s));
          closeTabSearch();
        }
      } else if (e.key === 'Escape') {
        closeTabSearch();
      }
    });
    // Fechar modal ao clicar fora
    tabSearchModal.addEventListener('click', (e) => {
      if (e.target === tabSearchModal) closeTabSearch();
    });

    // === LISTENERS IPC DO MAIN.JS (Menu de Contexto -> TTS / Caderno) ===
    if (window.ninja && window.ninja.onSpeakSelection) {
      window.ninja.onSpeakSelection((text) => { speakText(text); });
    }
    if (window.ninja && window.ninja.onAppendToNotebook) {
      window.ninja.onAppendToNotebook((citation) => {
        try {
          notebookContent.value += citation;
          localStorage.setItem(NOTEBOOK_KEY, notebookContent.value);
          notebookStatus.textContent = 'Trecho grifado e salvo no Caderno!';
          setTimeout(() => { notebookStatus.textContent = 'Salvo automaticamente'; }, 3000);
        } catch {}
      });
    }

    // Atalhos globais
    document.addEventListener('keydown', (e) => {
      // Ctrl+Shift+A: Buscar Abas
      if (e.ctrlKey && e.shiftKey && e.key === 'A') {
        e.preventDefault();
        if (tabSearchModal.classList.contains('open')) closeTabSearch();
        else openTabSearch();
      }
      // Ctrl+Shift+D: Tela Dividida
      if (e.ctrlKey && e.shiftKey && e.key === 'D') {
        e.preventDefault();
        toggleSplitView();
      }
      // Alt+P: Picture-in-Picture
      if (e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        const pipBtn = document.getElementById('pipBtn');
        if (pipBtn) pipBtn.click();
      }
      // Escape fecha modais
      if (e.key === 'Escape') {
        closeTabSearch();
      }
    });

    // === CADERNO DE INSIGHTS & DEVOCIONAL ===
    const notebookBtn = document.getElementById('notebookBtn');
    const notebookPanel = document.getElementById('notebookPanel');
    const closeNotebookBtn = document.getElementById('closeNotebookBtn');
    const notebookContent = document.getElementById('notebookContent');
    const notebookStatus = document.getElementById('notebookStatus');
    const NOTEBOOK_KEY = 'grace-notebook';
    let notebookSaveTimeout = null;

    try { notebookContent.value = localStorage.getItem(NOTEBOOK_KEY) || ''; } catch {}

    function toggleNotebook() {
      // BUG FIX: Fechar painel de Histórico se estiver aberto antes de alternar Notas
      if (historyPanel.classList.contains('open')) {
        historyPanel.classList.remove('open');
        historyToggleBtn.classList.remove('active');
      }
      const isOpen = notebookPanel.classList.toggle('open');
      notebookBtn.classList.toggle('active', isOpen);
      if (window.ninja.setSidePanelWidth) {
        window.ninja.setSidePanelWidth(isOpen ? 360 : 0);
      }
      syncViewOffset();
    }

    notebookBtn.addEventListener('click', toggleNotebook);
    closeNotebookBtn.addEventListener('click', () => {
      notebookPanel.classList.remove('open');
      notebookBtn.classList.remove('active');
      if (window.ninja.setSidePanelWidth) window.ninja.setSidePanelWidth(0);
    });

    notebookContent.addEventListener('input', () => {
      notebookStatus.textContent = 'Salvando...';
      clearTimeout(notebookSaveTimeout);
      notebookSaveTimeout = setTimeout(() => {
        try { localStorage.setItem(NOTEBOOK_KEY, notebookContent.value); } catch {}
        notebookStatus.textContent = 'Salvo automaticamente';
      }, 800);
    });

    // === AMPLIFICADOR DE ÁUDIO NATIVO (Web Audio API) ===
    const audioBoostBtn = document.getElementById('audioBoostBtn');
    const audioBoostLabel = document.getElementById('audioBoostLabel');
    const AUDIO_LABELS = ['🔉 100%', '🔊 150%', '🔊 200%', '🔊 250%'];

    async function cycleAudioBoost() {
      if (!window.ninja || !window.ninja.cycleAudioBoost) return;
      const result = await window.ninja.cycleAudioBoost();
      audioBoostLabel.textContent = AUDIO_LABELS[result.level] || '🔉 100%';
      audioBoostBtn.classList.toggle('audio-active', result.level > 0);
    }
    audioBoostBtn.addEventListener('click', cycleAudioBoost);

    // Inicializar label do audio boost
    if (window.ninja && window.ninja.getAudioBoostLevel) {
      window.ninja.getAudioBoostLevel().then(level => {
        audioBoostLabel.textContent = AUDIO_LABELS[level] || '🔉 100%';
        audioBoostBtn.classList.toggle('audio-active', level > 0);
      }).catch(() => {});
    }

    // === PICTURE-IN-PICTURE (PiP) ===
    const pipBtn = document.getElementById('pipBtn');
    if (pipBtn) {
      pipBtn.addEventListener('click', async () => {
        if (!window.ninja || !window.ninja.togglePip) return;
        try {
          const tabs = await window.ninja.getTabs();
          const active = tabs.find(t => t.active);
          if (!active) return;
          const result = await window.ninja.togglePip(active.id);
          if (result && result.error) {
            console.warn('PiP:', result.error);
          }
        } catch (e) { console.warn('PiP error:', e); }
      });
    }

    // === SOM AMBIENTE (Brown Noise / Chuva em Pemberley) - Web Audio API pura, 100% offline ===
    let ambientSoundCtx = null;
    let ambientSoundNode = null;
    let ambientSoundGain = null;
    let ambientSoundActive = false;

    function createBrownNoise() {
      // Gerar buffer de Brown Noise via Web Audio API
      const ctx = ambientSoundCtx;
      const bufferSize = 2 * ctx.sampleRate;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + (0.02 * white)) / 1.02;
        lastOut = output[i];
        output[i] *= 3.5; // Compensar ganho
      }
      return buffer;
    }

    function toggleAmbientSound() {
      const btn = document.getElementById('ambientSoundBtn');
      if (!btn) return;

      if (ambientSoundActive) {
        // Desativar
        if (ambientSoundGain) {
          ambientSoundGain.gain.setTargetAtTime(0, ambientSoundCtx.currentTime, 0.1);
        }
        setTimeout(() => {
          if (ambientSoundNode) { try { ambientSoundNode.stop(); } catch {} }
          ambientSoundNode = null;
        }, 200);
        ambientSoundActive = false;
        btn.textContent = '🌧️ Chuva: Off';
        btn.classList.remove('active');
      } else {
        // Ativar
        if (!ambientSoundCtx) {
          ambientSoundCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (ambientSoundCtx.state === 'suspended') {
          ambientSoundCtx.resume();
        }
        const buffer = createBrownNoise();
        ambientSoundNode = ambientSoundCtx.createBufferSource();
        ambientSoundNode.buffer = buffer;
        ambientSoundNode.loop = true;

        // Filtro passa-baixa para suavizar (420Hz = chuva suave)
        const filter = ambientSoundCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;

        // Volume suave
        ambientSoundGain = ambientSoundCtx.createGain();
        ambientSoundGain.gain.value = 0.15;

        ambientSoundNode.connect(filter);
        filter.connect(ambientSoundGain);
        ambientSoundGain.connect(ambientSoundCtx.destination);
        ambientSoundNode.start(0);

        ambientSoundActive = true;
        btn.textContent = '🌧️ Chuva: On';
        btn.classList.add('active');
      }
    }

    // Adicionar botão de som ambiente ao painel de notas (será injetado quando painel abrir)
    function injectAmbientSoundButton() {
      const notebookHeader = document.querySelector('#notebookPanel .panel-header');
      if (!notebookHeader) return;
      if (document.getElementById('ambientSoundBtn')) return; // Já existe

      const btn = document.createElement('button');
      btn.id = 'ambientSoundBtn';
      btn.className = 'pill-btn';
      btn.style.cssText = 'font-size:10px;height:22px;padding:2px 6px;margin-left:auto;';
      btn.title = 'Som Ambiente: Chuva em Pemberley (Brown Noise para TDAH)';
      btn.textContent = '🌧️ Chuva: Off';
      btn.addEventListener('click', toggleAmbientSound);

      // Inserir antes do botão fechar
      const closeBtn = notebookHeader.querySelector('#closeNotebookBtn');
      if (closeBtn) {
        notebookHeader.insertBefore(btn, closeBtn);
      } else {
        notebookHeader.appendChild(btn);
      }
    }

    // Hook para injetar botão quando painel de notas abrir
    const _origToggleNotebook = typeof toggleNotebook === 'function' ? toggleNotebook : null;
    if (_origToggleNotebook) {
      toggleNotebook = function() {
        _origToggleNotebook();
        setTimeout(injectAmbientSoundButton, 100);
      };
    }

    // === RÉGUA DE LEITURA (ativa/desativa com Modo Leitura) ===
    let readingRulerActive = false;
    async function toggleReadingRuler(enable) {
      try {
        const shouldEnable = Boolean(enable);
        if (window.graceNeuroAPI && typeof window.graceNeuroAPI.getNeuroPrefs === 'function' && typeof window.graceNeuroAPI.setNeuroPrefs === 'function') {
          const cur = await window.graceNeuroAPI.getNeuroPrefs();
          const nextPrefs = Object.assign({}, cur || {}, {
            master: shouldEnable ? true : (cur ? cur.master : true),
            readingRuler: shouldEnable
          });
          await window.graceNeuroAPI.setNeuroPrefs(nextPrefs);
          readingRulerActive = shouldEnable;
          return;
        }
        if (!window.ninja) return;
        const currentTabs = await window.ninja.getTabs();
        const activeTab = currentTabs.find(t => t.active);
        if (!activeTab) return;
        const isNewTab = !activeTab.url || activeTab.url === '' ||
          activeTab.url.includes('newtab.html') || activeTab.url === 'grace://newtab';
        if (isNewTab) return;
        if (shouldEnable && !readingRulerActive) {
          await window.ninja.enableReadingRuler(activeTab.id);
          readingRulerActive = true;
        } else if (!shouldEnable && readingRulerActive) {
          await window.ninja.disableReadingRuler(activeTab.id);
          readingRulerActive = false;
        }
      } catch (e) { console.warn('Reading ruler toggle failed:', e); }
    }

    // Hook na função toggleReaderMode existente para ativar/desativar régua
    const _origToggleReaderMode = toggleReaderMode;
    toggleReaderMode = async function() {
      await _origToggleReaderMode();
      toggleReadingRuler(readerModeActive);
    };

    // === COFRE DE SESSÃO (Salvar/Restaurar) ===
    async function saveVaultSession() {
      if (!window.ninja || !window.ninja.saveVaultWithNotebook) return;
      const notebookText = notebookContent.value || '';
      const result = await window.ninja.saveVaultWithNotebook(notebookText);
      if (result && result.success) {
        notebookStatus.textContent = '🔒 Sessão salva no Cofre (' + result.tabCount + ' abas)';
        setTimeout(() => { notebookStatus.textContent = 'Salvo automaticamente'; }, 3000);
      }
    }

    async function restoreVaultSession() {
      if (!window.ninja || !window.ninja.restoreVaultSession) return;
      const result = await window.ninja.restoreVaultSession();
      if (result && result.success) {
        // Restaurar texto do caderno se disponível
        if (result.notebook) {
          notebookContent.value = result.notebook;
          try { localStorage.setItem(NOTEBOOK_KEY, result.notebook); } catch {}
        }
        notebookStatus.textContent = '✅ Sessão restaurada (' + result.tabCount + ' abas)';
        setTimeout(() => { notebookStatus.textContent = 'Salvo automaticamente'; }, 3000);
      } else {
        notebookStatus.textContent = '❌ Nenhum cofre encontrado';
        setTimeout(() => { notebookStatus.textContent = 'Salvo automaticamente'; }, 3000);
      }
    }

    // Adicionar botões de Cofre no cabeçalho do painel de Notas
    const notebookHeader = document.querySelector('.notebook-header');
    if (notebookHeader) {
      const vaultContainer = document.createElement('div');
      vaultContainer.style.cssText = 'display:flex;gap:4px;align-items:center;';
      vaultContainer.innerHTML = `
        <button class="pill-btn" id="saveVaultBtn" title="Salvar Sessão (Ctrl+Shift+S)" style="font-size:10px;height:22px;padding:2px 6px;">💾 Salvar</button>
        <button class="pill-btn" id="restoreVaultBtn" title="Restaurar Sessão" style="font-size:10px;height:22px;padding:2px 6px;">📂 Restaurar</button>
      `;
      // Inserir antes do botão fechar
      const closeBtn = notebookHeader.querySelector('#closeNotebookBtn');
      notebookHeader.insertBefore(vaultContainer, closeBtn);

      document.getElementById('saveVaultBtn').addEventListener('click', saveVaultSession);
      document.getElementById('restoreVaultBtn').addEventListener('click', restoreVaultSession);
    }

    // Atalhos de teclado
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === 'd') { e.preventDefault(); addBookmarkBtn.click(); }
      if (e.ctrlKey && e.key === 'h') { e.preventDefault(); toggleHistoryPanel(); }
      if (e.ctrlKey && e.key === 'f') { e.preventDefault(); toggleFocusMode(); }
      if (e.ctrlKey && e.shiftKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); saveVaultSession(); }
    });

    if (window.ninja.onToggleHistoryPanel) {
      window.ninja.onToggleHistoryPanel(() => toggleHistoryPanel());
    }
    if (window.ninja.onToggleFocusMode) {
      window.ninja.onToggleFocusMode(() => toggleFocusMode());
    }

    // === COFRE DE SENHAS CRIPTOGRAFADO (🔑) ===
    const vaultKeyBtn = document.getElementById('vaultKeyBtn');
    if (vaultKeyBtn && window.ninja) {
      // Verificar se há credencial salva para o domínio atual
      async function checkVaultForCurrentTab() {
        try {
          const tabs = await window.ninja.getTabs();
          const active = tabs.find(t => t.active);
          if (!active || !active.url) { vaultKeyBtn.classList.remove('has-credential'); return; }
          let domain;
          try { domain = new URL(active.url).hostname; } catch { vaultKeyBtn.classList.remove('has-credential'); return; }
          const cred = await window.ninja.getCredential(domain);
          vaultKeyBtn.classList.toggle('has-credential', !!cred);
          vaultKeyBtn.title = cred ? `🔑 Preencher login (${cred.username})` : '🔒 Salvar login neste site';
        } catch { vaultKeyBtn.classList.remove('has-credential'); }
      }

      vaultKeyBtn.addEventListener('click', async () => {
        try {
          const tabs = await window.ninja.getTabs();
          const active = tabs.find(t => t.active);
          if (!active || !active.url) return;
          let domain;
          try { domain = new URL(active.url).hostname; } catch { return; }

          const existingCred = await window.ninja.getCredential(domain);
          if (existingCred) {
            // Já tem credencial: preencher automaticamente
            const result = await window.ninja.autofillLogin(active.id);
            if (result && result.success) {
              vaultKeyBtn.style.color = '#34D399';
              setTimeout(() => { vaultKeyBtn.style.color = ''; checkVaultForCurrentTab(); }, 1500);
            }
          } else {
            // Sem credencial: solicitar usuário/senha e salvar
            const username = prompt(`Salvar login para ${domain}\n\nUsuário / Email:`);
            if (username === null) return;
            const password = prompt('Senha:');
            if (password === null) return;
            const saveResult = await window.ninja.saveCredential(domain, username, password);
            if (saveResult && saveResult.success) {
              vaultKeyBtn.classList.add('has-credential');
              vaultKeyBtn.title = `🔑 Preencher login (${username})`;
            }
          }
        } catch (e) { console.warn('Vault key error:', e); }
      });

      // Verificar credencial ao trocar de aba ou navegar
      checkVaultForCurrentTab();
      if (window.ninja.onStateUpdated) {
        window.ninja.onStateUpdated(() => { setTimeout(checkVaultForCurrentTab, 300); });
      }
    }

    // === FAVICONS COLORIDOS NAS ABAS ===
    function getFaviconUrl(url) {
      if (!url) return '';
      try {
        const hostname = new URL(url).hostname;
        return 'https://www.google.com/s2/favicons?domain=' + hostname + '&sz=64';
      } catch { return ''; }
    }

    // Sobrescrever renderização de abas para incluir favicon colorido
    const _origRenderTabs = typeof renderTabs === 'function' ? renderTabs : null;
    function renderTabsWithFavicons(tabList) {
      tabBar.querySelectorAll('.tab').forEach(el => el.remove());
      for (const tab of tabList) {
        const el = document.createElement('div');
        el.className = 'tab' + (tab.active ? ' active' : '');
        el.dataset.id = tab.id;
        const faviconSrc = tab.favicon || getFaviconUrl(tab.url);
        const faviconHtml = faviconSrc
          ? '<img class="tab-favicon" src="' + faviconSrc + '" alt="" onerror="this.style.display=\'none\'">'
          : '<svg class="icon-svg" viewBox="0 0 24 24" style="flex-shrink:0"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/></svg>';
        el.innerHTML = faviconHtml +
          '<span class="tab-title">' + escapeHtml(tab.title || 'Nova Aba') + '</span>' +
          '<span class="tab-close" data-close="' + tab.id + '">&times;</span>';
        tabBar.insertBefore(el, newTabBtn);
      }
    }

    // === BARRA COMPACTA 🧠 ESTACIONAR PENSAMENTO (visível ACIMA da WebContentsView) ===
    const parkThoughtNavBtn = document.getElementById('parkThoughtNavBtn');
    const brainQuickBar = document.getElementById('brainQuickBar');
    const brainQuickInput = document.getElementById('brainQuickInput');
    const brainQuickSaveBtn = document.getElementById('brainQuickSaveBtn');
    const brainQuickCloseBtn = document.getElementById('brainQuickCloseBtn');
    let brainBarOpen = false;

    function openBrainBar() {
      if (!brainQuickBar || !brainQuickInput) return;
      brainQuickBar.classList.remove('hidden');
      brainBarOpen = true;
      setTimeout(() => brainQuickInput.focus(), 50);
      // Notificar main process para ajustar TOP_OFFSET (+40px)
      if (window.ninja && window.ninja.setBrainBarOffset) {
        window.ninja.setBrainBarOffset(true);
      }
    }

    function closeBrainBar() {
      if (!brainQuickBar) return;
      brainQuickBar.classList.add('hidden');
      brainBarOpen = false;
      brainQuickInput.value = '';
      // Devolver 40px à WebContentsView
      if (window.ninja && window.ninja.setBrainBarOffset) {
        window.ninja.setBrainBarOffset(false);
      }
    }

    function saveBrainThought() {
      const val = brainQuickInput.value.trim();
      if (!val) return;
      const now = new Date();
      const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      const entry = '[' + timeStr + '] ' + val;
      if (window.ninja && window.ninja.highlightAndSaveToNotes) {
        window.ninja.highlightAndSaveToNotes(null, entry).catch(() => {});
      }
      brainQuickInput.value = '';
      // Toast de confirmação
      let toast = document.getElementById('brainQuickToast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'brainQuickToast';
        toast.className = 'brain-quick-toast';
        toast.textContent = '✅ Pensamento salvo em Notas!';
        document.body.appendChild(toast);
      }
      toast.classList.add('visible');
      setTimeout(() => toast.classList.remove('visible'), 2500);
      closeBrainBar();
    }

    if (parkThoughtNavBtn && brainQuickBar && brainQuickInput) {
      parkThoughtNavBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (brainBarOpen) { closeBrainBar(); } else { openBrainBar(); }
      });
      brainQuickInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { saveBrainThought(); }
        if (e.key === 'Escape') { closeBrainBar(); }
      });
      if (brainQuickSaveBtn) brainQuickSaveBtn.addEventListener('click', saveBrainThought);
      if (brainQuickCloseBtn) brainQuickCloseBtn.addEventListener('click', closeBrainBar);
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && brainBarOpen) { closeBrainBar(); }
      });
    }

    // === SINCRONIZAÇÃO UNIFICADA: STREAKS + CONTAS (IPC -> barra superior) ===
    const eveningBanner = document.getElementById('eveningPendingBanner');
    const eveningText = document.getElementById('eveningPendingText');
    let currentDailyStatus = null;

    function parseDateBR(str) {
      if (!str) return null;
      const parts = str.split('/');
      if (parts.length === 3) { const d = parseInt(parts[0],10), m = parseInt(parts[1],10)-1, y = parseInt(parts[2],10); return new Date(y < 100 ? y+2000 : y, m, d); }
      const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (iso) return new Date(parseInt(iso[1]), parseInt(iso[2])-1, parseInt(iso[3]));
      return null;
    }

    function getUrgentBills(bills) {
      if (!Array.isArray(bills)) return [];
      const today = new Date(); today.setHours(0,0,0,0);
      return bills.filter(b => {
        if (b.paid) return false;
        const due = parseDateBR(b.dueDate); if (!due) return false;
        due.setHours(0,0,0,0);
        const diff = Math.round((due - today) / 86400000);
        return diff <= 3; // hoje, amanhã, 2 ou 3 dias
      }).sort((a, b) => {
        const da = parseDateBR(a.dueDate) || new Date(9999,0,1);
        const db = parseDateBR(b.dueDate) || new Date(9999,0,1);
        return da - db;
      });
    }

    function formatBillShort(bill) {
      const amt = bill.amount ? 'R$ ' + Number(bill.amount).toFixed(2).replace('.',',') : '';
      const due = parseDateBR(bill.dueDate);
      const fmt = due ? String(due.getDate()).padStart(2,'0')+'/'+String(due.getMonth()+1).padStart(2,'0') : '';
      // Extrair nome curto da descrição (ex: "Internet" de "Conta de Internet")
      let name = (bill.desc || '').replace(/^[^\w]*/, '').split('–')[0].trim();
      if (name.length > 12) name = name.substring(0, 12) + '.';
      return name + (amt ? ' ' + amt : '') + (fmt ? ' (' + fmt + ')' : '');
    }

    function updateDailyBadge(payload) {
      currentDailyStatus = payload;
      if (!eveningBanner || !eveningText) return;

      const streaks = payload && payload.streaks ? payload.streaks : null;
      const bills = payload && payload.bills ? payload.bills : [];
      const today = new Date().toISOString().slice(0, 10);

      const duoDone = !!(streaks && streaks.duolingo);
      const coddyDone = !!(streaks && streaks.coddy);
      const missionsOk = duoDone && coddyDone;
      const urgentBills = getUrgentBills(bills);
      const billsOk = urgentBills.length === 0;

      if (missionsOk && billsOk) {
        eveningText.textContent = '✅ Dia em Dia – Tudo Feito!';
        eveningBanner.style.background = 'rgba(52, 211, 153, 0.16)';
        eveningBanner.style.color = '#34D399';
        eveningBanner.style.borderColor = 'rgba(52, 211, 153, 0.4)';
        eveningBanner.classList.add('visible');
        eveningBanner.onclick = null;
      } else if (!billsOk && missionsOk) {
        // Só contas pendentes
        const first = urgentBills[0];
        eveningText.textContent = '🚨 ' + formatBillShort(first) + (urgentBills.length > 1 ? ' +' + (urgentBills.length-1) : '');
        eveningBanner.style.background = 'rgba(239, 68, 68, 0.12)';
        eveningBanner.style.color = '#F87171';
        eveningBanner.style.borderColor = 'rgba(239, 68, 68, 0.3)';
        eveningBanner.classList.add('visible');
        eveningBanner.onclick = null;
      } else if (billsOk && !missionsOk) {
        // Só metas pendentes
        if (duoDone && !coddyDone) {
          eveningText.textContent = '🟡 Coddy pendente até 23h59';
          eveningBanner.onclick = () => { if (window.ninja && window.ninja.getTabs) window.ninja.getTabs().then(t => { const a = t.find(x=>x.active); if(a) window.ninja.navigate(a.id,'https://coddy.tech'); }); };
        } else if (!duoDone && coddyDone) {
          eveningText.textContent = '🟡 Duolingo pendente até 23h59';
          eveningBanner.onclick = () => { if (window.ninja && window.ninja.getTabs) window.ninja.getTabs().then(t => { const a = t.find(x=>x.active); if(a) window.ninja.navigate(a.id,'https://www.duolingo.com'); }); };
        } else {
          eveningText.textContent = '🟡 Duolingo/Coddy pendente até 23h59';
          eveningBanner.onclick = () => { if (window.ninja && window.ninja.getTabs) window.ninja.getTabs().then(t => { const a = t.find(x=>x.active); if(a) window.ninja.navigate(a.id,'https://www.duolingo.com'); }); };
        }
        eveningBanner.style.background = 'rgba(197, 160, 89, 0.12)';
        eveningBanner.style.color = '#C5A059';
        eveningBanner.style.borderColor = 'rgba(197, 160, 89, 0.3)';
        eveningBanner.classList.add('visible');
      } else {
        // Ambos pendentes: mostrar conta urgente + metas
        const first = urgentBills[0];
        eveningText.textContent = '🚨 ' + formatBillShort(first) + ' – 🟡 Metas';
        eveningBanner.style.background = 'rgba(239, 68, 68, 0.12)';
        eveningBanner.style.color = '#F87171';
        eveningBanner.style.borderColor = 'rgba(239, 68, 68, 0.3)';
        eveningBanner.classList.add('visible');
        eveningBanner.onclick = null;
      }
    }

    // Listener IPC unificado: daily-status-updated
    if (window.ninja && window.ninja.onDailyStatusUpdated) {
      window.ninja.onDailyStatusUpdated(updateDailyBadge);
    }
    // Compatibilidade retroativa: listener antigo streaks-updated
    if (window.ninja && window.ninja.onStreaksUpdated) {
      window.ninja.onStreaksUpdated(state => { updateDailyBadge({ streaks: state, bills: currentDailyStatus ? currentDailyStatus.bills : [] }); });
    }
    // Carregar estado inicial unificado via IPC (com timeout de segurança)
    try {
      if (window.ninja && window.ninja.getDailyStreaks) {
        const initTimeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000));
        Promise.race([
          Promise.all([
            window.ninja.getDailyStreaks().catch(() => null),
            window.ninja.getBills ? window.ninja.getBills().catch(() => []) : Promise.resolve([])
          ]),
          initTimeout
        ]).then(([streaks, bills]) => {
          updateDailyBadge({ streaks, bills });
        }).catch(() => {});
      }
    } catch(e) {}
    // Fallback periódico
    setInterval(() => {
      try {
        if (window.ninja && window.ninja.getDailyStreaks) {
          Promise.all([
            window.ninja.getDailyStreaks().catch(() => null),
            window.ninja.getBills ? window.ninja.getBills().catch(() => []) : Promise.resolve([])
          ]).then(([streaks, bills]) => {
            updateDailyBadge({ streaks, bills });
          }).catch(() => {});
        }
      } catch(e) {}
    }, 60000);

    // === LISTENER: Timer 5 Min disparado pelo newtab (⏱️ Só 5 Min) ===
    window.addEventListener('grace-start-timer', (e) => {
      const minutes = e.detail && e.detail.minutes ? e.detail.minutes : 5;
      // Ativar o timer da nav-bar com a duração especificada
      const timerMainBtn = document.getElementById('timerMainBtn');
      const timerDisplay = document.getElementById('timerDisplay');
      const timerPresetBtn = document.getElementById('timerPresetBtn');
      if (timerMainBtn && timerDisplay) {
        // Definir duração e iniciar
        if (typeof startTimerWithMinutes === 'function') {
          startTimerWithMinutes(minutes);
        } else {
          // Fallback: clicar no preset e iniciar manualmente
          if (timerPresetBtn) timerPresetBtn.textContent = minutes + 'm';
          timerDisplay.textContent = String(minutes).padStart(2, '0') + ':00';
          timerMainBtn.click();
        }
      }
    });

    // === DETECÇÃO AUTOMÁTICA DE MISSÕES AO NAVEGAR ===
    if (window.ninja && window.ninja.onStateUpdated) {
      window.ninja.onStateUpdated((state) => {
        if (state && state.tabs) {
          const active = state.tabs.find(t => t.active);
          if (active && active.url) {
            // Notificar o newtab (se estiver carregado) sobre a navegação
            try {
              const views = document.querySelectorAll('webview');
              // A detecção é feita via localStorage compartilhado
              // O newtab lê localStorage ao renderizar missões
            } catch {}
          }
        }
        // Re-verificar streaks via IPC quando estado muda
        if (window.ninja && window.ninja.getDailyStreaks) {
          window.ninja.getDailyStreaks().then(state => {
            if (state) updateStreakBadge(state);
          }).catch(() => {});
        }
      });
    }

    // === INIT ===
    // Sinalizar ready IMEDIATAMENTE - DOM acessível para testes E2E antes de qualquer IPC
    window.__graceReady = true;
    // Adiar todo o trabalho async para o próximo tick do event loop
    // Isso permite que executeJavaScript dos testes seja processado sem bloqueio
    setTimeout(async function initDeferred() {
      try {
      // Carregar estado inicial via getTabs (fallback caso state-updated ainda não tenha chegado)
      const initialTabs = await window.ninja.getTabs();
      if (initialTabs && initialTabs.length > 0) {
        tabs = initialTabs;
        const active = tabs.find(t => t.active);
        activeTabId = active ? active.id : null;
        // Renderizar abas iniciais COM FAVICONS
        renderTabsWithFavicons(tabs);
        for (const tab of tabs) {
          const el = document.createElement('div');
          el.className = 'tab' + (tab.active ? ' active' : '');
          el.dataset.id = tab.id;
          el.innerHTML = `
            <svg class="icon-svg" viewBox="0 0 24 24" style="flex-shrink:0"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/></svg>
            <span class="tab-title">${escapeHtml(tab.title || 'Nova Aba')}</span>
            <span class="tab-close" data-close="${tab.id}">&times;</span>
          `;
          tabBar.insertBefore(el, newTabBtn);
        }
      }
      // Carregar favoritos
      try {
        bookmarks = await window.ninja.getBookmarks();
        if (bookmarks && bookmarks.length > 0) {
          renderBookmarksFromData(bookmarks);
        }
      } catch {}

      // Handler do botão Importar Brave
      const importBraveBtn = document.getElementById('importBraveBtn');
      if (importBraveBtn) {
        importBraveBtn.addEventListener('click', async () => {
          if (!window.ninja || !window.ninja.importBraveBookmarks) return;
          importBraveBtn.textContent = '⏳ Importando...';
          importBraveBtn.disabled = true;
          try {
            const result = await window.ninja.importBraveBookmarks();
            if (result && result.success) {
              importBraveBtn.textContent = `✅ ${result.importedCount} importados!`;
              setTimeout(() => { importBraveBtn.textContent = '📥 Importar Brave'; importBraveBtn.disabled = false; }, 3000);
            } else {
              importBraveBtn.textContent = '❌ Brave não encontrado';
              setTimeout(() => { importBraveBtn.textContent = '📥 Importar Brave'; importBraveBtn.disabled = false; }, 3000);
            }
          } catch (e) {
            importBraveBtn.textContent = '📥 Importar Brave';
            importBraveBtn.disabled = false;
          }
        });
      }

      syncViewOffset();
 } catch(e) { console.warn('Init error (non-blocking):', e); }
    }, 0); // setTimeout(0) libera o event loop para testes E2E antes de qualquer IPC