// Frontend tests: public/app.js runs in a small DOM stub (node:vm) so the
// browser-only parts — history in localStorage, overview rendering, view
// switching, copy buttons — can be tested without a browser.
// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const appSource = readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
const indexHtml = readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const adminHtml = readFileSync(path.join(root, 'public', 'admin.html'), 'utf8');
const stylesCss = readFileSync(path.join(root, 'public', 'styles.css'), 'utf8');

function makeClassList() {
  const set = new Set();
  return {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) set.delete(c);
        else set.add(c);
      } else if (force) set.add(c);
      else set.delete(c);
    },
    contains: (c) => set.has(c),
  };
}

function makeElement(id) {
  return {
    id,
    handlers: {},
    addEventListener(type, fn) {
      (this.handlers[type] ||= []).push(fn);
    },
    classList: makeClassList(),
    textContent: '',
    innerHTML: '',
    value: '',
    dataset: {},
    style: {},
    scrollIntoView() {},
    focus() {},
    select() {},
  };
}

const FIXTURE_CATEGORIES = [
  { name: 'docker', title: 'Docker', count: 214 },
  { name: 'git', title: 'Git', count: 267 },
  { name: 'linux', title: 'Linux', count: 513 },
  { name: 'powershell', title: 'PowerShell', count: 398 },
];

function fixtureEntry(id, category, command, level = 1) {
  return {
    id,
    category,
    command,
    title: command,
    description: `What ${command} does, explained.`,
    example: `${command} --example`,
    tags: `${category},core`,
    level,
  };
}

const FIXTURE_ESSENTIAL = [
  fixtureEntry(1, 'docker', 'docker ps'),
  fixtureEntry(2, 'docker', 'docker images'),
  fixtureEntry(3, 'git', 'git status'),
  fixtureEntry(4, 'git', 'git add .'),
  fixtureEntry(5, 'linux', 'ls -la'),
  fixtureEntry(6, 'linux', 'cd ..'),
  fixtureEntry(7, 'powershell', 'Get-ChildItem'),
  fixtureEntry(8, 'powershell', 'Get-Process'),
  fixtureEntry(9, 'docker', 'docker build .'),
  fixtureEntry(10, 'git', 'git commit'),
  fixtureEntry(11, 'linux', 'pwd'),
  fixtureEntry(12, 'powershell', 'Set-Location'),
];

async function loadApp({ categories = [], essential = [], entries = [] } = {}) {
  const elements = {};
  const storage = new Map();
  const fetches = [];
  const clipboard = [];
  const documentHandlers = {};
  const byId = new Map([...essential, ...entries].map((e) => [e.id, e]));
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    URL,
    URLSearchParams,
    navigator: {
      clipboard: {
        writeText: async (text) => {
          clipboard.push(text);
        },
      },
    },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    fetch: async (url) => {
      const u = String(url);
      fetches.push(u);
      return {
        json: async () => {
          if (u.includes('/api/categories')) return { categories };
          if (u.includes('level=1')) return { entries: essential, total: essential.length };
          const detail = u.match(/^\/api\/entries\/(\d+)$/);
          if (detail) return { entry: byId.get(Number(detail[1])) || null };
          return { entries, total: entries.length };
        },
      };
    },
    document: {
      getElementById: (id) => (elements[id] ||= makeElement(id)),
      querySelectorAll: () => [],
      addEventListener(type, fn) {
        (documentHandlers[type] ||= []).push(fn);
      },
      createElement: () => makeElement('created'),
      body: { appendChild() {} },
    },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(appSource, context, { filename: 'app.js' });
  // Let init()'s async fetches settle.
  await new Promise((resolve) => setTimeout(resolve, 30));
  return {
    context,
    elements,
    storage,
    fetches,
    clipboard,
    // Values cross the vm boundary as JSON strings: vm-created objects
    // have a different prototype, so plain deepEqual would fail on them.
    run: (code) => vm.runInContext(code, context),
    fire: (id, type, event) => {
      const el = elements[id];
      (el.handlers[type] || []).forEach((fn) => fn(event));
    },
    fireDocument: (type, event) => {
      (documentHandlers[type] || []).forEach((fn) => fn(event));
    },
  };
}

// A fake click target whose closest() answers from a selector map, the
// way the delegated document click handler in app.js expects.
function clickOn(map) {
  return { target: { closest: (selector) => map[selector] || null } };
}

function fakeButton(dataset = {}) {
  return { dataset, classList: makeClassList(), textContent: '' };
}

test('history: record, dedup, cap, and clear', async () => {
  const app = await loadApp();
  assert.equal(app.run('JSON.stringify(history)'), '[]');
  assert.equal(app.elements['history-section'].classList.contains('hidden'), true);

  app.run(`history = recordHistory(history, { id: 7, command: 'docker ps' }); saveHistory(history); renderHistory();`);
  assert.deepEqual(JSON.parse(app.storage.get('ct-history')), [{ id: 7, command: 'docker ps' }]);
  assert.equal(app.elements['history-section'].classList.contains('hidden'), false);
  assert.match(app.elements['history-list'].innerHTML, /docker ps/);
  assert.match(app.elements['history-view-list'].innerHTML, /docker ps/);

  // Viewing it again moves it to the top instead of duplicating it.
  app.run(`history = recordHistory(history, { id: 9, command: 'ls -la' }); history = recordHistory(history, { id: 7, command: 'docker ps' }); saveHistory(history); renderHistory();`);
  assert.deepEqual(
    JSON.parse(app.storage.get('ct-history')).map((h) => h.id),
    [7, 9],
  );

  // Capped at 10, most recent first.
  app.run('for (let i = 0; i < 12; i++) history = recordHistory(history, { id: 100 + i, command: "cmd" + i }); saveHistory(history);');
  const stored = JSON.parse(app.storage.get('ct-history'));
  assert.equal(stored.length, 10);
  assert.equal(stored[0].id, 111);
  assert.equal(stored[9].id, 102);

  // The clear button empties it.
  app.fire('clear-history', 'click');
  assert.deepEqual(JSON.parse(app.storage.get('ct-history')), []);
  assert.equal(app.elements['history-section'].classList.contains('hidden'), true);
});

test('history: bad stored data is ignored', async () => {
  const app = await loadApp();
  app.storage.set(
    'ct-history',
    JSON.stringify([{ id: 'x' }, { command: 'no-id' }, { id: 3, command: 'grep -r' }, null, 'junk']),
  );
  assert.equal(app.run('JSON.stringify(loadHistory())'), JSON.stringify([{ id: 3, command: 'grep -r' }]));
});

test('public page has an Admin button and contact socials; admin page has the login', () => {
  // Topbar: Admin button links to /admin; the old GitHub button is gone.
  assert.match(indexHtml, /<a class="admin-btn" href="\/admin">Admin<\/a>/);
  assert.ok(!indexHtml.includes('class="github"'), 'topbar GitHub button must be gone');
  assert.ok(!indexHtml.includes('github.com/erffanhub-00/web-cheat-terminal'), 'topbar repo link must be gone');
  // Contact: Telegram, X and GitHub with exact URLs, opening in a new tab.
  for (const url of ['https://t.me/erffan_hub', 'https://x.com/Erffanhub_00', 'https://github.com/erffanhub-00']) {
    assert.ok(indexHtml.includes(`href="${url}" target="_blank" rel="noopener"`), `contact link missing: ${url}`);
  }
  assert.match(indexHtml, />CONTACT</);
  assert.match(indexHtml, /Less searching/);
  assert.match(indexHtml, />Categories</);
  assert.match(adminHtml, /Admin login/);
});

test('minimal cleanup: filler text is gone and type stays readable', () => {
  const filler = [
    'PERSONAL DEVELOPER REFERENCE',
    'A focused collection of commands',
    'WCT — 001',
    'FIELD NOTES / 2026',
    'TERMINAL / REFERENCE',
    'ALL SYSTEMS OPERATIONAL',
    'A compact reference space',
    'WEB CHEAT TERMINAL / PERSONAL KNOWLEDGE BASE',
    'BUILT FOR BUILDING',
    '01 — LIBRARY',
    'POPULAR',
    'PRESS ENTER',
    'LIVE SEARCH',
    'workspace /',
    'Shell commands, system tools',
    'Windows shell, automation',
    'Version control workflows',
    'Containers, images, compose',
    'MIN READ',
    'OWNER ONLY',
    'ADMIN PANEL',
    'Only the owner can manage commands',
  ];
  for (const text of filler) {
    assert.ok(!indexHtml.includes(text), `index filler remains: ${text}`);
    assert.ok(!adminHtml.includes(text), `admin filler remains: ${text}`);
    assert.ok(!appSource.includes(text), `app filler remains: ${text}`);
  }
  assert.match(stylesCss, /--muted: #a7abb8/);
  assert.match(stylesCss, /body \{[\s\S]*?font-size: 15px/);
  assert.match(stylesCss, /\.detail \.desc \{[^}]*font-size: 16px; line-height: 1\.7/);
  assert.ok(!/font-size: (?:9|10|11|12)px/.test(stylesCss), 'public CSS has type below the readable floor');
  assert.ok(!/font: (?:9|10)px/.test(stylesCss), 'public CSS has a micro-label below 11px');
});

test('overview: category cards, sidebar nav and mobile chips use live counts', async () => {
  const app = await loadApp({ categories: FIXTURE_CATEGORIES, essential: FIXTURE_ESSENTIAL });
  const cards = app.elements['category-cards'].innerHTML;
  assert.match(cards, /data-cat-card="linux"/);
  assert.match(cards, />513</);
  assert.match(cards, />214</);
  assert.match(cards, /\$_/); // Linux glyph
  const nav = app.elements['nav-categories'].innerHTML;
  assert.match(nav, /data-nav="category" data-cat="docker"/);
  assert.match(nav, />267</);
  const chips = app.elements['mobile-nav'].innerHTML;
  assert.match(chips, /data-nav="overview"/);
  assert.match(chips, /data-nav="favorites"/);
  assert.match(chips, /data-nav="history"/);
  assert.match(chips, /data-cat="powershell"/);
});

test('overview panels: essential snippets and quick access are real entries', async () => {
  const app = await loadApp({ categories: FIXTURE_CATEGORIES, essential: FIXTURE_ESSENTIAL });
  const snippets = app.elements['essential-list'].innerHTML;
  // Round-robin across categories: docker, git, linux, powershell, docker.
  const order = [...snippets.matchAll(/data-open="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(order, [1, 3, 5, 7, 2]);
  assert.match(snippets, /data-copy-id="1"/);
  assert.match(snippets, /docker ps/);
  const quick = app.elements['quick-list'].innerHTML;
  const quickOrder = [...quick.matchAll(/data-open="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(quickOrder, [4, 6, 8, 9, 10]);
});

test('snippet copy button copies the command and records history', async () => {
  const app = await loadApp({ categories: FIXTURE_CATEGORIES, essential: FIXTURE_ESSENTIAL });
  const button = fakeButton({ copyId: '1' });
  button.textContent = 'Copy';
  app.fireDocument('click', clickOn({ '[data-copy-id]': button }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(app.clipboard, ['docker ps']);
  assert.deepEqual(JSON.parse(app.storage.get('ct-history')), [{ id: 1, command: 'docker ps' }]);
  assert.equal(button.textContent, 'Copied');
});

test('category card and nav switch to a filtered browse view', async () => {
  const app = await loadApp({ categories: FIXTURE_CATEGORIES, essential: FIXTURE_ESSENTIAL });
  app.fireDocument('click', clickOn({ '[data-cat-card]': fakeButton({ catCard: 'git' }) }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(app.run('currentView'), 'browse');
  assert.equal(app.run('activeCategory'), 'git');
  assert.equal(app.elements['browse-title'].textContent, 'Git');
  assert.equal(app.elements['view-browse'].classList.contains('hidden'), false);
  assert.equal(app.elements['hero'].classList.contains('hidden'), true);
  assert.ok(app.fetches.some((u) => u.includes('category=git')), app.fetches.join(', '));

  app.fireDocument('click', clickOn({ '[data-nav]': fakeButton({ nav: 'favorites' }) }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(app.run('activeCategory'), 'favorites');
  assert.match(app.elements['status'].textContent, /No favorites yet/);

  app.fireDocument('click', clickOn({ '[data-nav]': fakeButton({ nav: 'overview' }) }));
  assert.equal(app.run('currentView'), 'overview');
  assert.equal(app.elements['view-overview'].classList.contains('hidden'), false);
});

test('live search from the overview opens browse and queries the API', async () => {
  const app = await loadApp({
    categories: FIXTURE_CATEGORIES,
    essential: FIXTURE_ESSENTIAL,
    entries: [fixtureEntry(1, 'docker', 'docker ps')],
  });
  app.elements['search'].value = 'docker ps';
  app.fire('search', 'input');
  await new Promise((resolve) => setTimeout(resolve, 220));
  assert.equal(app.run('currentView'), 'browse');
  assert.ok(app.fetches.some((u) => u.includes('q=docker+ps')), app.fetches.join(', '));
  assert.match(app.elements['list'].innerHTML, /docker ps/);
  assert.match(app.elements['status'].textContent, /1 command matching/);
});

test('level chip filters the browse list', async () => {
  const app = await loadApp({ categories: FIXTURE_CATEGORIES, essential: FIXTURE_ESSENTIAL });
  app.fireDocument('click', clickOn({ '[data-nav]': fakeButton({ nav: 'browse' }) }));
  app.fireDocument('click', clickOn({ '.level-chip': fakeButton({ level: '1' }) }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(app.run('activeLevel'), 1);
  assert.ok(app.fetches.some((u) => u.includes('level=1&limit=200') || u.includes('level=1')), app.fetches.join(', '));
});

test('opening an entry shows the teaching detail and favorite toggle persists', async () => {
  const app = await loadApp({ categories: FIXTURE_CATEGORIES, essential: FIXTURE_ESSENTIAL });
  app.fireDocument('click', clickOn({ '[data-open]': fakeButton({ open: '3' }) }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(app.run('currentView'), 'browse');
  const detail = app.elements['detail'].innerHTML;
  assert.match(detail, /What it does/);
  assert.match(detail, /What git status does, explained\./);
  assert.match(detail, /Example/);
  assert.match(detail, /git status --example/);
  assert.match(detail, /id="copy-btn"/);
  assert.match(detail, /id="fav-toggle"/);
  assert.deepEqual(JSON.parse(app.storage.get('ct-history')), [{ id: 3, command: 'git status' }]);

  const favButton = fakeButton({ action: 'fav' });
  app.fireDocument('click', clickOn({ '[data-action]': favButton }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(JSON.parse(app.storage.get('ct-favorites')), [3]);
  assert.equal(app.elements['fav-count'].textContent, '1');
  assert.match(app.elements['detail'].innerHTML, /★ Favorited/);
});
