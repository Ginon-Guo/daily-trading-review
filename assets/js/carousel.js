/* ============================================================
   MARKET CHRONICLE — Carousel Engine
   Data-driven card carousel with snap-scroll, keyboard, touch,
   autoplay, and dynamic card rendering.
   ============================================================ */

const Carousel = (() => {
  'use strict';

  /**
   * Create a carousel instance
   * @param {HTMLElement} container - The .carousel-container element
   * @param {Array} cardsData - Array of card data objects from JSON
   * @param {Object} options
   */
  function create(container, cardsData, options = {}) {
    const track = container.querySelector('.carousel-track');
    const dotsContainer = container.querySelector('.carousel-dots');
    const arrowLeft = container.querySelector('.carousel-arrow.left');
    const arrowRight = container.querySelector('.carousel-arrow.right');

    if (!track || !dotsContainer) return null;

    // State
    let currentIndex = 0;
    let autoplayTimer = null;
    let isPaused = false;
    let isTransitioning = false;
    let scrollRAF = null;
    const autoplayMs = options.autoplayMs || 5000;
    const totalCards = cardsData.length;

    if (totalCards === 0) return null;

    // --- Render cards into track ---
    function renderCards() {
      track.innerHTML = '';
      cardsData.forEach((card, idx) => {
        const el = document.createElement('div');
        el.className = 'card' + (idx === 0 ? ' active' : '');
        el.dataset.index = idx;
        el.innerHTML = buildCardHTML(card);
        track.appendChild(el);
      });
    }

    // --- Build HTML for each card type ---
    function buildCardHTML(card) {
      const header = buildHeader(card);
      const tags = buildTags(card.tags);
      const body = buildBody(card);
      return header + tags + body;
    }

    function buildHeader(card) {
      const dateHtml = card.date
        ? `<span class="card-subdate">${card.date}</span>`
        : '';
      return `
        <div class="card-header">
          <div class="card-title">${card.title}</div>
          ${dateHtml}
        </div>`;
    }

    function buildTags(tags) {
      if (!tags || tags.length === 0) return '';
      const cls = t => t.type === 'red' ? 'tag tag-red' : t.type === 'green' ? 'tag tag-green' : t.type === 'amber' ? 'tag tag-amber' : 'tag';
      return `<div class="card-tags">${tags.map(t => `<span class="${cls(t)}">${t.text}</span>`).join('')}</div>`;
    }

    function buildBody(card) {
      switch (card.type) {
        case 'dashboard': return buildDashboard(card.data);
        case 'market-data': return buildMarketData(card.data);
        case 'sectors': return buildSectors(card);
        case 'capital-flow': return buildCapitalFlow(card.data);
        case 'spotlight': return buildSpotlight(card.data);
        case 'thesis': return buildThesis(card.data);
        case 'watchlist': return buildWatchlist(card.data);
        default: return '<div class="card-body"></div>';
      }
    }

    function buildDashboard(data) {
      const dirCls = d => d.direction === 'up' ? 'up' : 'down';
      const arrow = d => d.direction === 'up' ? '▲' : '▼';
      return `<div class="card-body">
        <div class="dashboard-grid">${data.indices.map(d => `
          <div class="index-card">
            <div class="index-name">${d.name}</div>
            <div class="index-value">${d.value}</div>
            <div class="index-change ${dirCls(d)}">${arrow(d)} ${d.change}</div>
          </div>`).join('')}
        </div>
        <div class="qualitative-line">${data.summary}</div>
      </div>`;
    }

    function buildMarketData(data) {
      const colorCls = c => c === 'gold' ? 'gold' : c === 'red' ? 'red' : c === 'green' ? 'green' : '';
      return `<div class="card-body">
        <div class="data-list">${data.stats.map(s => `
          <div class="data-row">
            <span class="data-label">${s.label}</span>
            <span class="data-value ${colorCls(s.color)}">${s.value}${s.sub ? `<span class="sub-info">${s.sub}</span>` : ''}</span>
          </div>`).join('')}
        </div>
        <div class="sentiment-section">
          <div class="sentiment-label">
            <span>市场情绪</span>
            <span><span style="color:var(--red)">▲ ${data.sentiment.upPct}%</span> &nbsp; <span style="color:var(--green)">▼ ${data.sentiment.downPct}%</span></span>
          </div>
          <div class="sentiment-bar">
            <div class="up-seg" style="width:${data.sentiment.upPct}%"></div>
            <div class="down-seg" style="width:${data.sentiment.downPct}%"></div>
          </div>
          <div class="sentiment-meta">${data.sentiment.meta.map(m => {
            const dotCls = m.color === 'red' ? 'dot red' : m.color === 'green' ? 'dot green' : 'dot gold';
            return `<span><span class="${dotCls}"></span>${m.label} ${m.value}</span>`;
          }).join('')}</div>
        </div>
      </div>`;
    }

    function buildSectors(card) {
      const dirSuffix = card.direction === 'up' ? 'up' : 'down';
      const dirIcon = card.direction === 'up' ? '▲' : '▼';
      return `<div class="card-body">
        <div class="sector-list">${card.data.sectors.map(s => `
          <div class="sector-item">
            <div class="sector-top">
              <span class="sector-name">${s.name}</span>
              <span class="sector-change ${dirSuffix}">${dirIcon} ${s.change}</span>
            </div>
            <div class="sector-bar-wrap"><div class="sector-bar-fill ${dirSuffix}" style="width:${s.pct}%"></div></div>
            <div class="sector-desc">${s.desc}</div>
          </div>`).join('')}
        </div>
      </div>`;
    }

    function buildCapitalFlow(data) {
      return `<div class="card-body">
        <div class="flow-grid">
          <div>
            <div class="flow-col-title inflow">${data.inflow.title}</div>
            ${data.inflow.items.map(i => `<div class="flow-item"><span class="name">${i.name}</span><span class="val red">${i.value}</span></div>`).join('')}
          </div>
          <div>
            <div class="flow-col-title outflow">${data.outflow.title}</div>
            ${data.outflow.items.map(i => `<div class="flow-item"><span class="name">${i.name}</span><span class="val green">${i.value}</span></div>`).join('')}
          </div>
        </div>
        <div class="flow-central">
          <div class="flow-central-title">${data.northbound.title}</div>
          ${data.northbound.rows.map(r => {
            const colorCls = r.color === 'gold' ? 'gold' : r.color === 'red' ? 'red' : r.color === 'green' ? 'green' : '';
            return `<div class="flow-central-row"><span class="l">${r.label}</span><span class="r ${colorCls}">${r.value}</span></div>`;
          }).join('')}
        </div>
        <div class="warning-bar"><strong>⚠️ 关键矛盾：</strong>${data.warning}</div>
      </div>`;
    }

    function buildSpotlight(data) {
      const typeIcon = t => t === 'leader' ? '▲' : t === 'flash' ? '⚡' : '▼';
      return `<div class="card-body">
        <div class="spotlight-list">${data.items.map(i => `
          <div class="spot-item ${i.type}">
            <div class="spot-label">${typeIcon(i.type)} ${i.label}</div>
            <div class="spot-main">${i.main}</div>
            <div class="spot-sub">${i.sub}</div>
          </div>`).join('')}
        </div>
      </div>`;
    }

    function buildThesis(data) {
      return `<div class="card-body">
        <div class="thesis-wrap">
          <div class="thesis-quote">&ldquo;</div>
          <div class="thesis-text">${data.text}</div>
          <div class="thesis-sub">${data.sub}</div>
          <div class="thesis-quote bottom">&ldquo;</div>
        </div>
      </div>`;
    }

    function buildWatchlist(data) {
      return `<div class="card-body">
        <div class="watchlist">${data.items.map(i => `
          <div class="watch-item">
            <div class="watch-num">${i.num}</div>
            <div class="watch-text"><span class="sig">${i.text}</span><span class="sub">${i.sub}</span></div>
          </div>`).join('')}
        </div>
        <div class="footer-note">${data.footer}</div>
      </div>`;
    }

    // --- Dots ---
    function createDots() {
      dotsContainer.innerHTML = '';
      for (let i = 0; i < totalCards; i++) {
        const dot = document.createElement('button');
        dot.className = 'carousel-dot' + (i === 0 ? ' active' : '');
        dot.dataset.index = i;
        dot.setAttribute('aria-label', `跳转到第 ${i + 1} 张卡片`);
        dot.addEventListener('click', () => goTo(i));
        dotsContainer.appendChild(dot);
      }
    }

    // --- Track padding to center first/last ---
    function setTrackPadding() {
      const cardW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-w'));
      const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-gap'));
      const vw = container.clientWidth;
      const pad = Math.max(0, (vw - cardW) / 2);
      track.style.paddingLeft = pad + 'px';
      track.style.paddingRight = pad + 'px';
    }

    // --- Update active ---
    function updateActiveCard() {
      const trackRect = track.getBoundingClientRect();
      const trackCenter = trackRect.left + trackRect.width / 2;
      const cards = track.querySelectorAll('.card');
      let closestIdx = 0;
      let closestDist = Infinity;
      cards.forEach((card, idx) => {
        const rect = card.getBoundingClientRect();
        const dist = Math.abs(rect.left + rect.width / 2 - trackCenter);
        if (dist < closestDist) { closestDist = dist; closestIdx = idx; }
      });
      if (closestIdx !== currentIndex) {
        currentIndex = closestIdx;
        updateUI();
      }
    }

    function updateUI() {
      const cards = track.querySelectorAll('.card');
      const dots = dotsContainer.querySelectorAll('.carousel-dot');
      cards.forEach((c, i) => c.classList.toggle('active', i === currentIndex));
      dots.forEach((d, i) => d.classList.toggle('active', i === currentIndex));
      if (arrowLeft) arrowLeft.classList.toggle('hidden', currentIndex === 0);
      if (arrowRight) arrowRight.classList.toggle('hidden', currentIndex === totalCards - 1);
    }

    function goTo(index) {
      if (isTransitioning) return;
      if (index < 0 || index >= totalCards) return;
      if (index === currentIndex && index === 0) { /* allow re-nav to same for scrollIntoView */ }
      isTransitioning = true;
      currentIndex = index;
      updateUI();
      const cards = track.querySelectorAll('.card');
      cards[index].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      resetAutoplay();
      setTimeout(() => { isTransitioning = false; }, 500);
    }

    function goNext() { if (currentIndex < totalCards - 1) goTo(currentIndex + 1); }
    function goPrev() { if (currentIndex > 0) goTo(currentIndex - 1); }

    // --- Autoplay ---
    function startAutoplay() {
      stopAutoplay();
      autoplayTimer = setInterval(() => {
        if (!isPaused) {
          goTo(currentIndex < totalCards - 1 ? currentIndex + 1 : 0);
        }
      }, autoplayMs);
    }

    function stopAutoplay() {
      if (autoplayTimer) { clearInterval(autoplayTimer); autoplayTimer = null; }
    }

    function resetAutoplay() { if (!isPaused) startAutoplay(); }

    // --- Event binding ---
    function bindEvents() {
      // Arrows
      if (arrowLeft) arrowLeft.addEventListener('click', goPrev);
      if (arrowRight) arrowRight.addEventListener('click', goNext);

      // Scroll
      track.addEventListener('scroll', () => {
        if (scrollRAF) return;
        scrollRAF = requestAnimationFrame(() => {
          scrollRAF = null;
          updateActiveCard();
          resetAutoplay();
        });
      });

      // Keyboard
      document.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
      });

      // Touch pause
      track.addEventListener('touchstart', () => pauseAutoplay(), { passive: true });
      track.addEventListener('touchend', () => resumeAutoplay(), { passive: true });

      // Hover pause
      container.addEventListener('mouseenter', pauseAutoplay);
      container.addEventListener('mouseleave', resumeAutoplay);

      // Visibility
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopAutoplay();
        else if (!isPaused) startAutoplay();
      });

      // Resize
      window.addEventListener('resize', setTrackPadding);
    }

    function pauseAutoplay() { isPaused = true; stopAutoplay(); }
    function resumeAutoplay() { isPaused = false; startAutoplay(); }

    // --- Init ---
    function init() {
      renderCards();
      createDots();
      setTrackPadding();
      bindEvents();
      updateUI();
      startAutoplay();
      setTimeout(updateActiveCard, 100);
    }

    init();

    // Public API
    return {
      goTo,
      goNext,
      goPrev,
      destroy: () => {
        stopAutoplay();
        track.innerHTML = '';
      }
    };
  }

  return { create };
})();
