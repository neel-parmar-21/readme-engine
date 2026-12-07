# Neel README Engine

Graphite Chrome SVGs and GitHub statistics for the Neel Parmar profile. Node.js 24 is the preview and Vercel runtime. FontTools is the Python dependency for outline generation and SVG path validation. The runtime has no npm dependencies.

## Local preview

```powershell
npm run preview
```

Open [the local preview](http://127.0.0.1:4173/). Select a width and GitHub surroundings. The preview displays labeled sample statistics when live data and the validated snapshot are unavailable.

## Regenerate and test

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe scripts/generate-font-outlines.py
.venv/Scripts/python.exe scripts/generate-assets.py --current-year 2026
.venv/Scripts/python.exe scripts/validate-assets.py
npm test
```

Generated SVGs are in `public/assets/`. Vercel serves this directory at `/assets/` and runs `api/stats.js` at `/api/stats`. The endpoint accepts `?motion=off` for a static SVG.

Set `GH_READ_TOKEN` for authenticated GitHub GraphQL queries and `STATS_SNAPSHOT_REPOSITORY` to the engine’s repository name for its public snapshot. Set local values in `.env` and deployment values in the Vercel project. The snapshot workflow also needs `GH_READ_TOKEN` in the engine repository’s Actions secrets.

Review [third-party notices](LICENSES.md) before distributing the artwork.
