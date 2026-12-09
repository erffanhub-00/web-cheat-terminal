# Contributing

Thanks for helping improve web-cheat-terminal.

## Development

```bash
npm ci
npm test
npm run check:frontend
npm run dev
```

After changing anything in `public/`, run `npm run bundle:frontend` so `src/frontend-embedded.js` stays in sync; `npm run check:frontend` verifies this without writing files.

Keep `README.md` (English) and `README_fa.md` (Persian) in sync, including the language-switch link at the top and the `## Me` block at the end.
