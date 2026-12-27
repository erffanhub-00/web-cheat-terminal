![Web Cheat-Terminal](assets/banner-jellykit.svg)

# web-cheat-terminal

> [فارسی](README_fa.md)

The web version of cheat-terminal — search your cheat sheets from the browser, without installing anything. The same commands as the terminal version (Linux, PowerShell, Docker, Git) with live search, categories, usefulness filter and one-click copy.

**Live site:** https://web-cheat-terminal.erffanhub.workers.dev

- **Live search** while you type — in the command, title, description and tags. The best result comes first: the command that is exactly what you typed, then commands starting with it, then the rest.
- **A full browser**: category sidebar with live counts, results list, and a detail pane that teaches you the command — what it does, an example (if it has one), and its tags.
- **A calm, minimal dark interface**: category cards, essential commands and quick access, with favorites and history in the sidebar. Clear type, no filler. Same live search underneath.
- **Copy** any command with one click.
- **Usefulness filter**: Essential, Common or Advanced — every command has a grade.
- **Favorites**: star the commands you use a lot; saved only in your own browser.
- **History**: commands you recently viewed or copied, right there in the sidebar. Click them to open again, clear them whenever you like. Like favorites, this is stored only in your own browser.
- **No sign-up, no login** — visitors can only browse and copy; there is no way to add or change anything.

## Admin panel

Content management belongs only to the site owner, from the `/admin` page with a password — the **Admin** button in the top bar leads there:

- Add, edit and delete commands (command, title, description, category, tags, example, usefulness level)
- Add, edit and delete categories (deleting a category that has commands first requires moving or deleting its commands)
- Find anything fast: the command list has live search, plus category and usefulness filters, and loads page by page so it stays fast.
- Import and export with files: download everything as one JSON file, edit it and put it back. Import shows a preview first — how many are new, how many will update, how many stay unchanged — and only updates an existing command when the file has more to say.
- Login with a password — the password is not in the code, it is set with `wrangler secret` (see below). Until a password is set, admin login is disabled entirely — no default password works on the live site.

## Run locally

```sh
git clone https://github.com/erffanhub-00/web-cheat-terminal.git
cd web-cheat-terminal
npm install
npm run seed:local   # builds the local database and fills it from data/seed.json
npm run dev          # http://localhost:8787
```

For local testing, create a file called `.dev.vars` and put a password of your own choosing in it for local use:

```sh
ADMIN_PASSWORD=<a password you choose for local testing>
```

This file stays only on your own computer — it is gitignored and never committed. On the real site the password comes from the Worker secret.

## Deploy on Cloudflare (free)

The site is already deployed: https://web-cheat-terminal.erffanhub.workers.dev — the D1 database is called `cheat-terminal`. To deploy again or from scratch:

```sh
npx wrangler login
npx wrangler d1 create cheat-terminal
```

Put the printed ID in place of `database_id` in `wrangler.toml`, then:

```sh
npx wrangler d1 migrations apply cheat-terminal --remote
npm run seed:remote
npx wrangler secret put ADMIN_PASSWORD
npx wrangler deploy
```

The site comes up on `https://web-cheat-terminal.<your-subdomain>.workers.dev`.

After entering the password, that password is both the admin panel login and the session-signing key — changing it invalidates all previous sessions.

## API

All output is JSON:

- `GET /api/categories` — categories with command counts
- `GET /api/entries?q=&category=&level=&ids=&limit=&offset=` — search and filter; `level` takes a number (1 to 3) or a name (essential/common/advanced); `ids` is a comma-separated list of IDs for favorites
- `GET /api/entries/:id` — one command
- `POST /api/admin/login` — `{ "password": "..." }`, sets a session cookie
- `GET /api/admin/me`, `POST /api/admin/logout`
- `GET/POST /api/admin/entries`, `PUT/DELETE /api/admin/entries/:id`
- `GET/POST /api/admin/categories`, `PUT/DELETE /api/admin/categories/:name`
- `GET /api/admin/export` — download all commands and categories as one JSON file (seed format)
- `POST /api/admin/import` — upload a JSON file; with `?dryRun=1` it shows the import preview without writing anything

## Tests

```sh
npm test
```

Unit tests for the API handlers (search and ranking, filters, levels, CRUD, admin login/rejection) — all should be green. For a real smoke test, run `bash scripts/smoke-test.sh`: it starts the local server and checks the pages and API with curl (home page, `/api/categories`, search ranking, admin login with a wrong password must return 401).

## Tech

Cloudflare Workers (plain JavaScript, no build step) + D1 (the same SQLite) + static frontend on the Worker itself. No runtime dependencies; only wrangler is needed for development and deploy.

## License

MIT — see [LICENSE](LICENSE).

---

## Me
[![Telegram](https://img.shields.io/badge/Telegram-erffan__hub-blue?style=for-the-badge&logo=telegram)](https://t.me/erffan_hub)
[![Twitter](https://img.shields.io/badge/Twitter-@Erffanhub__00-000000?style=for-the-badge&logo=x&logoColor=white)](https://x.com/Erffanhub_00)
[![Gist](https://img.shields.io/badge/Gist-Profile-000000?style=for-the-badge&logo=github)](https://gist.github.com/erffanhub-00)
[![Github](https://img.shields.io/badge/Github-Profile-000000?style=for-the-badge&logo=github)](https://github.com/erffanhub-00)
