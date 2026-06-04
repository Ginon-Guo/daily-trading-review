/* ============================================================
   MARKET CHRONICLE — Application Shell
   Date routing, navigation, page transitions
   ============================================================ */

(function() {
  'use strict';

  // --- State ---
  let indexData = null;
  let currentSlug = null;

  // --- DOM refs ---
  const els = {
    reviewContainer: document.getElementById('reviewContainer'),
    dateNavCurrent: document.getElementById('dateNavCurrent'),
    dateNavWeekday: document.getElementById('dateNavWeekday'),
    dateNavTitle: document.getElementById('dateNavTitle'),
    dateNavPrev: document.getElementById('dateNavPrev'),
    dateNavNext: document.getElementById('dateNavNext'),
    dateDropdown: document.getElementById('dateDropdown'),
    dateDropdownList: document.getElementById('dateDropdownList'),
    dateSelectorToggle: document.getElementById('dateSelectorToggle'),
    headerDateIndicator: document.getElementById('headerDateIndicator'),
    reviewSection: document.getElementById('reviewSection'),
    loadingEl: document.getElementById('loadingIndicator'),
    errorEl: document.getElementById('errorIndicator')
  };

  // --- Helper: get slug from URL ---
  function getSlugFromURL() {
    const params = new URLSearchParams(window.location.search);
    return params.get('date');
  }

  // --- Loading / Error UI ---
  function showLoading() {
    if (els.loadingEl) els.loadingEl.style.display = 'flex';
    if (els.errorEl) els.errorEl.style.display = 'none';
    if (els.reviewSection) els.reviewSection.style.display = 'none';
  }

  function showError(msg) {
    if (els.loadingEl) els.loadingEl.style.display = 'none';
    if (els.errorEl) {
      els.errorEl.style.display = 'flex';
      els.errorEl.querySelector('.error-msg').textContent = msg || '无法加载行情数据';
    }
    if (els.reviewSection) els.reviewSection.style.display = 'none';
  }

  function showReview() {
    if (els.loadingEl) els.loadingEl.style.display = 'none';
    if (els.errorEl) els.errorEl.style.display = 'none';
    if (els.reviewSection) els.reviewSection.style.display = 'flex';
  }

  // --- Load and render a review ---
  async function loadReview(slug) {
    if (!slug) return;
    showLoading();
    currentSlug = slug;

    try {
      const [review, index] = await Promise.all([
        MARKET_DATA.fetchReview(slug),
        indexData ? Promise.resolve(indexData) : MARKET_DATA.fetchIndex()
      ]);

      if (!indexData) indexData = index;

      renderReview(review, index);
      showReview();
      updateHeaderDate(slug);
      updateDateNav(slug, index);

      // Update URL without reload
      const url = new URL(window.location);
      url.searchParams.set('date', slug);
      window.history.replaceState({ slug }, '', url);
    } catch (err) {
      console.error('Failed to load review:', err);
      showError('未能加载 ' + slug + ' 的行情数据');
    }
  }

  // --- Render review page ---
  function renderReview(review, index) {
    const container = els.reviewContainer;
    if (!container) return;

    // Build carousel HTML structure
    container.innerHTML = `
      <div class="carousel-container">
        <button class="carousel-arrow left" aria-label="上一张">‹</button>
        <div class="carousel-track"></div>
        <button class="carousel-arrow right" aria-label="下一张">›</button>
        <div class="carousel-dots"></div>
      </div>
    `;

    // Wait a tick for DOM, then init carousel
    requestAnimationFrame(() => {
      Carousel.create(container.querySelector('.carousel-container'), review.cards, {
        autoplayMs: 6000
      });
    });
  }

  // --- Update date nav bar ---
  function updateDateNav(slug, index) {
    if (!index) return;

    const entry = MARKET_DATA.findEntry(index, slug);
    if (!entry) return;

    // Format date for display
    const [y, m, d] = slug.split('-');
    const displayDate = `${y}.${m}.${d}`;

    if (els.dateNavCurrent) els.dateNavCurrent.textContent = displayDate;
    if (els.dateNavWeekday) els.dateNavWeekday.textContent = entry.weekdayLabel;
    if (els.dateNavTitle) els.dateNavTitle.textContent = entry.title;

    // Prev/Next
    const adj = MARKET_DATA.getAdjacentDates(index, slug);
    if (els.dateNavPrev) {
      if (adj.prev) {
        els.dateNavPrev.href = '?date=' + adj.prev;
        els.dateNavPrev.disabled = false;
      } else {
        els.dateNavPrev.href = '#';
        els.dateNavPrev.disabled = true;
      }
    }
    if (els.dateNavNext) {
      if (adj.next) {
        els.dateNavNext.href = '?date=' + adj.next;
        els.dateNavNext.disabled = false;
      } else {
        els.dateNavNext.href = '#';
        els.dateNavNext.disabled = true;
      }
    }

    // Dropdown list
    renderDateDropdown(index, slug);
  }

  // --- Dropdown ---
  function renderDateDropdown(index, activeSlug) {
    const list = els.dateDropdownList;
    if (!list) return;

    list.innerHTML = '';
    // Show in reverse chronological order (already sorted that way)
    index.dates.forEach(d => {
      const item = document.createElement('a');
      item.className = 'date-dropdown-item';
      item.href = '?date=' + d.slug;
      const [y, m, day] = d.slug.split('-');
      item.innerHTML = `
        <span class="dd-date">${y}.${m}.${day}</span>
        <span class="dd-weekday">${d.weekdayLabel}</span>
        ${d.slug === activeSlug ? '<span class="dd-active"></span>' : ''}
      `;
      list.appendChild(item);
    });
  }

  // --- Header date indicator ---
  function updateHeaderDate(slug) {
    if (els.headerDateIndicator) {
      const [y, m, d] = slug.split('-');
      els.headerDateIndicator.textContent = `${y}.${m}.${d}`;
    }
  }

  // --- Toggle dropdown ---
  function toggleDropdown() {
    if (els.dateDropdown) {
      els.dateDropdown.classList.toggle('open');
    }
  }

  function closeDropdown() {
    if (els.dateDropdown) {
      els.dateDropdown.classList.remove('open');
    }
  }

  // --- Init ---
  async function init() {
    // Load index
    try {
      indexData = await MARKET_DATA.fetchIndex();
    } catch (err) {
      console.error('Failed to load index:', err);
      showError('站点数据加载失败');
      return;
    }

    // Determine which slug to show
    let slug = getSlugFromURL();
    if (!slug) {
      slug = MARKET_DATA.getLatestSlug(indexData);
    }

    // Validate slug exists
    if (!slug || !MARKET_DATA.findEntry(indexData, slug)) {
      // Fall back to latest
      slug = MARKET_DATA.getLatestSlug(indexData);
      if (!slug) {
        showError('暂无行情数据');
        return;
      }
    }

    // Load the review
    await loadReview(slug);

    // Dropdown toggle
    if (els.dateSelectorToggle) {
      els.dateSelectorToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleDropdown();
      });
    }

    document.addEventListener('click', closeDropdown);
  }

  // Go
  if (document.getElementById('reviewSection') || document.getElementById('reviewContainer')) {
    init();
  }

})();
