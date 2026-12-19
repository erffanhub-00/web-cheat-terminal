// Web Cheat Terminal — public frontend.
// No login, no editing. Favorites and history live only in this browser
// (localStorage). Views: overview (hero, categories, essentials),
// browse (ranked results + detail), history (mobile).

const LEVEL_NAMES = { 1: 'Essential', 2: 'Common', 3: 'Advanced' };
const LEVEL_DOT = { 1: 'dot-essential', 2: 'dot-common', 3: 'dot-advanced' };
const FAVORITES_KEY = 'ct-favorites';
const HISTORY_KEY = 'ct-history';
const HISTORY_MAX = 10;
// Card/nav glyphs and subtitles for the known categories. Categories the
// admin adds later still render, with a neutral glyph.
const CATEGORY_META = {
  linux: { icon: '$_', sub: 'Shell commands, system tools' },
  powershell: { icon: '>_', sub: 'Windows shell, automation' },
  git: { icon: '⑂', sub: 'Version control workflows' },
  docker: { icon: '▦', sub: 'Containers, images, compose' },
};

const searchInput = document.getElementById('search');
const searchClearBtn = document.getElementById('search-clear');
const navCategoriesEl = document.getElementById('nav-categories');
const mobileNavEl = document.getElementById('mobile-nav');
const categoryCardsEl = document.getElementById('category-cards');
const essentialListEl = document.getElementById('essential-list');
const quickListEl = document.getElementById('quick-list');
const levelsEl = document.getElementById('levels');
const listEl = document.getElementById('list');
const statusEl = document.getElementById('status');
const browseTitleEl = document.getElementById('browse-title');
const detailEl = document.getElementById('detail');
const countNoteEl = document.getElementById('count-note');
const favCountEl = document.getElementById('fav-count');
const crumbEl = document.getElementById('crumb-current');
const heroEl = document.getElementById('hero');
const viewOverviewEl = document.getElementById('view-overview');
const viewBrowseEl = document.getElementById('view-browse');
const viewHistoryEl = document.getElementById('view-history');
const historySectionEl = document.getElementById('history-section');
const historyListEl = document.getElementById('history-list');
const historyViewListEl = document.getElementById('history-view-list');
const historyEmptyEl = document.getElementById('history-empty');
const clearHistoryBtn = document.getElementById('clear-history');
const clearHistoryViewBtn = document.getElementById('clear-history-view');
const toastEl = document.getElementById('toast');

let categories = [];
let activeCategory = '';
let activeLevel = 0;
let favorites = loadFavorites();
let history = loadHistory();
let selectedId = null;
let detailEntry = null;
let currentView = 'overview';
let searchTimer = null;
const essentialById = new Map();

function loadFavorites() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function saveFavorites() {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
}

// History: recently viewed or copied commands, newest first, no
// duplicates, capped. Lives only in this browser, like favorites —
// nothing about it ever reaches the server.
function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((h) => h && Number.isInteger(h.id) && typeof h.command === 'string' && h.command)
      .slice(0, HISTORY_MAX);
  } catch {
    return [];
  }
}

function saveHistory(items) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
}

function recordHistory(items, entry) {
  const rest = items.filter((h) => h.id !== entry.id);
  return [{ id: entry.id, command: entry.command }, ...rest].slice(0, HISTORY_MAX);
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toastEl.classList.remove('show'), 1800);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  showToast('Copied ✓');
}

function flashCopied(button, label = 'COPIED') {
  if (!button) return;
  const original = button.textContent;
  button.textContent = label;
  setTimeout(() => {
    button.textContent = original;
  }, 1200);
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function categoryTitle(name) {
  const found = categories.find((c) => c.name === name);
  return found ? found.title : name;
}

function categoryMeta(name) {
  return CATEGORY_META[name] || { icon: '◇', sub: 'Commands and notes' };
}

function updateFavCount() {
  favCountEl.textContent = favorites.size > 0 ? String(favorites.size) : '';
}

// ---------- navigation / views ----------

function activeNavKey() {
  if (currentView === 'overview') return 'overview';
  if (currentView === 'history') return 'history';
  if (activeCategory === 'favorites') return 'favorites';
  if (activeCategory) return 'category:' + activeCategory;
  return 'browse';
}

function syncNavActive() {
  const key = activeNavKey();
  document.querySelectorAll('[data-nav]').forEach((button) => {
    const buttonKey = button.dataset.nav === 'category' ? 'category:' + button.dataset.cat : button.dataset.nav;
    button.classList.toggle('active', buttonKey === key);
  });
  const crumb =
    currentView === 'overview'
      ? 'overview'
      : currentView === 'history'
        ? 'history'
        : activeCategory === 'favorites'
          ? 'favorites'
          : activeCategory
            ? categoryTitle(activeCategory).toLowerCase()
            : 'browse all';
  crumbEl.textContent = crumb;
}

function setView(view) {
  currentView = view;
  heroEl.classList.toggle('hidden', view !== 'overview');
  viewOverviewEl.classList.toggle('hidden', view !== 'overview');
  viewBrowseEl.classList.toggle('hidden', view !== 'browse');
  viewHistoryEl.classList.toggle('hidden', view !== 'history');
  syncNavActive();
}

function syncBrowseHead() {
  browseTitleEl.textContent =
    activeCategory === 'favorites'
      ? 'Favorites'
      : activeCategory
        ? categoryTitle(activeCategory)
        : 'Browse all';
}

function goOverview() {
  activeCategory = '';
  selectedId = null;
  detailEntry = null;
  searchInput.value = '';
  syncSearchChrome();
  renderDetail(null);
  setView('overview');
  loadEntries();
}

function goBrowse(category) {
  activeCategory = category;
  setView('browse');
  syncBrowseHead();
  loadEntries();
}

function goHistory() {
  renderHistory();
  setView('history');
}

function renderNav() {
  navCategoriesEl.innerHTML = categories
    .map(
      (c) => `<button class="nav" type="button" data-nav="category" data-cat="${escapeHtml(c.name)}">
        <span class="ico">${escapeHtml(categoryMeta(c.name).icon)}</span> ${escapeHtml(c.title)}
        <span class="nav-count">${c.count}</span>
      </button>`,
    )
    .join('');
  const chips = [
    { nav: 'overview', label: 'Overview' },
    { nav: 'browse', label: 'Browse all' },
    { nav: 'favorites', label: '★ Favorites' },
    ...categories.map((c) => ({ nav: 'category', cat: c.name, label: c.title })),
    { nav: 'history', label: 'History' },
  ];
  mobileNavEl.innerHTML = chips
    .map(
      (chip) =>
        `<button class="mobile-chip" type="button" data-nav="${chip.nav}"${chip.cat ? ` data-cat="${escapeHtml(chip.cat)}"` : ''}>${escapeHtml(chip.label)}</button>`,
    )
    .join('');
  syncNavActive();
}

function renderCategoryCards() {
  categoryCardsEl.innerHTML = categories
    .map((c) => {
      const meta = categoryMeta(c.name);
      return `<button class="cat" type="button" data-cat-card="${escapeHtml(c.name)}">
        <span class="cat-top"><span class="cat-icon">${escapeHtml(meta.icon)}</span><span class="cat-count">${c.count} ITEMS</span></span>
        <h3>${escapeHtml(c.title)}</h3>
        <p>${escapeHtml(meta.sub)}</p>
      </button>`;
    })
    .join('');
}

function renderHistory() {
  historySectionEl.classList.toggle('hidden', history.length === 0);
  const rows = history
    .map(
      (h) => `<li><button class="history-btn" type="button" data-history="${h.id}" title="${escapeHtml(h.command)}">${escapeHtml(h.command)}</button></li>`,
    )
    .join('');
  historyListEl.innerHTML = rows;
  historyViewListEl.innerHTML = rows;
  historyEmptyEl.classList.toggle('hidden', history.length > 0);
}

// ---------- overview panels (real essential entries) ----------

async function loadEssential() {
  let entries;
  try {
    const response = await fetch('/api/entries?level=1&limit=100');
    const data = await response.json();
    entries = data.entries || [];
  } catch {
    essentialListEl.innerHTML = '<p class="panel-empty">Could not load commands.</p>';
    quickListEl.innerHTML = '<p class="panel-empty">Could not load commands.</p>';
    return;
  }
  // Round-robin across categories so the panels show a real mix, not
  // ten commands from whichever category sorts first.
  const byCategory = new Map(categories.map((c) => [c.name, []]));
  for (const entry of entries) {
    if (!byCategory.has(entry.category)) byCategory.set(entry.category, []);
    byCategory.get(entry.category).push(entry);
  }
  const picked = [];
  let added = true;
  while (picked.length < 10 && added) {
    added = false;
    for (const list of byCategory.values()) {
      if (list.length > 0 && picked.length < 10) {
        picked.push(list.shift());
        added = true;
      }
    }
  }
  for (const entry of picked) essentialById.set(entry.id, entry);

  const snippets = picked.slice(0, 5);
  const quick = picked.slice(5, 10);
  essentialListEl.innerHTML =
    snippets.length > 0
      ? snippets
          .map(
            (e) => `<article class="snippet" data-open="${e.id}">
              <div class="snip-meta"><span class="tag">${escapeHtml(categoryTitle(e.category))}</span> ${LEVEL_NAMES[e.level] || 'Common'}</div>
              <h4>${escapeHtml(e.title || e.command)}</h4>
              <div class="code"><span class="code-text">${escapeHtml(e.command)}</span><button class="copy" type="button" data-copy-id="${e.id}">COPY</button></div>
            </article>`,
          )
          .join('')
      : '<p class="panel-empty">No essential commands yet.</p>';
  quickListEl.innerHTML =
    quick.length > 0
      ? quick
          .map(
            (e) => `<button class="quick" type="button" data-open="${e.id}">
              <span class="quick-cmd">${escapeHtml(e.command)}</span>
              <small>${escapeHtml(categoryTitle(e.category))} <span class="arrow">↗</span></small>
            </button>`,
          )
          .join('')
      : '<p class="panel-empty">Nothing here yet.</p>';
}

// ---------- browse: results + detail ----------

async function loadEntries() {
  const params = new URLSearchParams();
  const q = searchInput.value.trim();
  if (q) params.set('q', q);
  if (activeCategory === 'favorites') {
    if (favorites.size === 0) {
      renderList([], 0);
      return;
    }
    params.set('ids', [...favorites].join(','));
  } else if (activeCategory) {
    params.set('category', activeCategory);
  }
  if (activeLevel) params.set('level', String(activeLevel));
  params.set('limit', '200');
  statusEl.textContent = 'Searching…';
  let data;
  try {
    const response = await fetch('/api/entries?' + params.toString());
    data = await response.json();
  } catch {
    statusEl.textContent = 'Could not reach the server. Is the Worker running?';
    listEl.innerHTML = '';
    return;
  }
  if (data.error) {
    statusEl.textContent = data.error;
    listEl.innerHTML = '';
    return;
  }
  renderList(data.entries, data.total);
}

function renderList(entries, total) {
  const q = searchInput.value.trim();
  if (total === 0) {
    statusEl.textContent =
      activeCategory === 'favorites' && !q
        ? 'No favorites yet — star a command to pin it here.'
        : 'No commands match. Try another search.';
  } else {
    statusEl.textContent = `${total} command${total === 1 ? '' : 's'}${q ? ` matching “${q}”` : ''}`;
  }
  listEl.innerHTML = entries
    .map(
      (e) => `<li class="result-row${e.id === selectedId ? ' selected' : ''}" data-id="${e.id}">
        <span class="dot ${LEVEL_DOT[e.level] || 'dot-common'}" title="${LEVEL_NAMES[e.level] || 'Common'}"></span>
        <span class="result-main">
          <span class="cmd">${escapeHtml(e.command)}</span>
          ${e.description ? `<span class="result-desc">${escapeHtml(e.description)}</span>` : ''}
        </span>
        <span class="tag">${escapeHtml(categoryTitle(e.category))}</span>
        <button class="fav-star${favorites.has(e.id) ? ' on' : ''}" type="button" data-star="${e.id}" title="Star as favorite" aria-label="Star as favorite">${favorites.has(e.id) ? '★' : '☆'}</button>
      </li>`,
    )
    .join('');
}

function renderDetail(entry) {
  detailEntry = entry;
  if (!entry) {
    detailEl.innerHTML =
      '<div class="detail-empty">Pick a command to see it in full — what it does, an example, and the copy button live here.</div>';
    return;
  }
  const tags = (entry.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const desc = (entry.description || '').trim();
  detailEl.innerHTML = `
    <h2>${escapeHtml(entry.title)}</h2>
    <div class="detail-chips">
      <span class="tag">${escapeHtml(categoryTitle(entry.category))}</span>
      <span class="chip"><span class="dot ${LEVEL_DOT[entry.level] || 'dot-common'}"></span>${LEVEL_NAMES[entry.level] || 'Common'}</span>
      <span class="detail-id">#${entry.id}</span>
    </div>
    <div class="code"><span class="code-text">${escapeHtml(entry.command)}</span><button class="copy" type="button" data-action="copy">COPY</button></div>
    <div class="desc-block">
      <div class="section-label">What it does</div>
      ${desc ? `<p class="desc">${escapeHtml(desc)}</p>` : '<p class="desc desc-empty">No description yet.</p>'}
    </div>
    ${entry.example ? `<div class="example-block">
      <div class="section-label">Example</div>
      <p class="example"><code>${escapeHtml(entry.example)}</code></p>
    </div>` : ''}
    ${tags.length > 0 ? `<div class="tag-chips">${tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
    <div class="detail-actions">
      <button class="copy-btn" type="button" id="copy-btn" data-action="copy">Copy command</button>
      <button class="fav-toggle${favorites.has(entry.id) ? ' on' : ''}" type="button" id="fav-toggle" data-action="fav">${favorites.has(entry.id) ? '★ Favorited' : '☆ Add to favorites'}</button>
    </div>`;
}

async function openEntry(id) {
  selectedId = id;
  document.querySelectorAll('.result-row').forEach((r) => {
    r.classList.toggle('selected', Number(r.dataset.id) === selectedId);
  });
  let entry = null;
  try {
    const response = await fetch('/api/entries/' + id);
    const data = await response.json();
    entry = data.entry || null;
  } catch {
    entry = null;
  }
  if (!entry) {
    showToast('Could not load the details.');
    return;
  }
  if (currentView !== 'browse') {
    setView('browse');
    syncBrowseHead();
  }
  renderDetail(entry);
  history = recordHistory(history, entry);
  saveHistory(history);
  renderHistory();
  detailEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function toggleFavorite(id) {
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  saveFavorites();
  updateFavCount();
}

// ---------- events ----------

function syncSearchChrome() {
  searchClearBtn.classList.toggle('hidden', searchInput.value.trim() === '');
}

searchInput.addEventListener('input', () => {
  syncSearchChrome();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    if (searchInput.value.trim() && currentView === 'overview') {
      setView('browse');
      syncBrowseHead();
    }
    loadEntries();
  }, 150);
});

searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && searchInput.value) {
    searchInput.value = '';
    syncSearchChrome();
    loadEntries();
  }
});

searchClearBtn.addEventListener('click', () => {
  searchInput.value = '';
  syncSearchChrome();
  loadEntries();
  searchInput.focus();
});

function focusSearch() {
  searchInput.focus();
  if (searchInput.select) searchInput.select();
}

document.getElementById('quick-search').addEventListener('click', focusSearch);
document.getElementById('topbar-brand').addEventListener('click', goOverview);
document.getElementById('essential-all').addEventListener('click', () => {
  activeLevel = 1;
  document.querySelectorAll('.level-chip').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.level) === activeLevel);
  });
  goBrowse('');
});

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    focusSearch();
  }
});

function clearHistory() {
  history = [];
  saveHistory(history);
  renderHistory();
  showToast('History cleared');
}
clearHistoryBtn.addEventListener('click', clearHistory);
clearHistoryViewBtn.addEventListener('click', clearHistory);

// One delegated click handler for everything rendered dynamically:
// nav, category cards, snippets, quick access, results, detail actions.
document.addEventListener('click', (event) => {
  const copyButton = event.target.closest('[data-copy-id]');
  if (copyButton) {
    const entry = essentialById.get(Number(copyButton.dataset.copyId));
    if (entry) {
      history = recordHistory(history, entry);
      saveHistory(history);
      renderHistory();
      copyText(entry.command);
      flashCopied(copyButton);
    }
    return;
  }
  const star = event.target.closest('[data-star]');
  if (star) {
    toggleFavorite(Number(star.dataset.star));
    if (detailEntry && detailEntry.id === Number(star.dataset.star)) renderDetail(detailEntry);
    loadEntries();
    return;
  }
  const action = event.target.closest('[data-action]');
  if (action && detailEntry) {
    if (action.dataset.action === 'copy') {
      history = recordHistory(history, detailEntry);
      saveHistory(history);
      renderHistory();
      copyText(detailEntry.command);
      flashCopied(action, action.classList.contains('copy-btn') ? 'Copied ✓' : 'COPIED');
    } else if (action.dataset.action === 'fav') {
      toggleFavorite(detailEntry.id);
      renderDetail(detailEntry);
      loadEntries();
    }
    return;
  }
  const nav = event.target.closest('[data-nav]');
  if (nav) {
    if (nav.dataset.nav === 'overview') goOverview();
    else if (nav.dataset.nav === 'browse') goBrowse('');
    else if (nav.dataset.nav === 'favorites') goBrowse('favorites');
    else if (nav.dataset.nav === 'history') goHistory();
    else if (nav.dataset.nav === 'category') goBrowse(nav.dataset.cat);
    return;
  }
  const card = event.target.closest('[data-cat-card]');
  if (card) {
    goBrowse(card.dataset.catCard);
    return;
  }
  const levelChip = event.target.closest('.level-chip');
  if (levelChip) {
    activeLevel = Number(levelChip.dataset.level);
    document.querySelectorAll('.level-chip').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.level) === activeLevel);
    });
    loadEntries();
    return;
  }
  const historyButton = event.target.closest('[data-history]');
  if (historyButton) {
    openEntry(Number(historyButton.dataset.history));
    return;
  }
  const open = event.target.closest('[data-open]');
  if (open) {
    openEntry(Number(open.dataset.open));
    return;
  }
  const row = event.target.closest('.result-row');
  if (row) openEntry(Number(row.dataset.id));
});

async function init() {
  renderHistory();
  updateFavCount();
  syncSearchChrome();
  try {
    const response = await fetch('/api/categories');
    const data = await response.json();
    categories = data.categories || [];
  } catch {
    statusEl.textContent = 'Could not reach the server. Is the Worker running?';
    return;
  }
  const total = categories.reduce((sum, c) => sum + c.count, 0);
  countNoteEl.textContent = `${total} commands · ${categories.length} categories — a compact reference space for everyday development.`;
  renderNav();
  renderCategoryCards();
  loadEssential();
  await loadEntries();
}

init();
