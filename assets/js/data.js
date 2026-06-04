/* ============================================================
   MARKET CHRONICLE — Data Loader
   ============================================================ */

const MARKET_DATA = (() => {
  'use strict';

  const BASE = 'data/';

  /**
   * Fetch the master index of all review dates
   */
  async function fetchIndex() {
    const res = await fetch(BASE + 'index.json');
    if (!res.ok) throw new Error(`Failed to load index: ${res.status}`);
    return res.json();
  }

  /**
   * Fetch review data for a specific date slug (YYYY-MM-DD)
   */
  async function fetchReview(slug) {
    const res = await fetch(BASE + slug + '.json');
    if (!res.ok) throw new Error(`Failed to load ${slug}: ${res.status}`);
    return res.json();
  }

  /**
   * Get the most recent date slug from the index
   */
  function getLatestSlug(index) {
    if (!index || !index.dates || index.dates.length === 0) return null;
    return index.dates[0].slug;
  }

  /**
   * Resolve a slug to its index entry
   */
  function findEntry(index, slug) {
    if (!index || !index.dates) return null;
    return index.dates.find(d => d.slug === slug) || null;
  }

  /**
   * Get previous/next slugs for navigation
   */
  function getAdjacentDates(index, slug) {
    const entry = findEntry(index, slug);
    if (!entry) return { prev: null, next: null };
    return {
      prev: entry.prevDate || null,
      next: entry.nextDate || null
    };
  }

  return {
    fetchIndex,
    fetchReview,
    getLatestSlug,
    findEntry,
    getAdjacentDates
  };
})();
