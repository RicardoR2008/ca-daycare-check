# CA DayCareCheck

Search California licensed child care centers and view official inspection data — citations, complaints, and visit history — pulled live from the California CDSS database.

## Data Sources

- **CKAN Data API** — `data.chhs.ca.gov` (facility listings, citation counts, complaint data)
- **CCLD Transparency API** — `ccld.dss.ca.gov/transparencyapi` (individual inspection reports)
- **CCLD Facility Search** — `ccld.dss.ca.gov/carefacilitysearch` (official detail pages)

## Quick Start (local dev)

```bash
npm install
npm run dev
```

Open http://localhost:5173 — the Vite dev server proxies API calls to `data.chhs.ca.gov` automatically.

## Deploy to Vercel (free)

### Option A: CLI (fastest)

```bash
npm i -g vercel
vercel
```

Follow the prompts. Done — you'll get a live URL.

### Option B: GitHub → Vercel

1. Push this project to a GitHub repo
2. Go to https://vercel.com/new
3. Import the repo
4. Click Deploy (no config needed — vercel.json handles the API proxy)

Your site will be live at `your-project.vercel.app` in about 60 seconds.

## How the CORS Proxy Works

The California CKAN API doesn't set CORS headers, so browser requests from your domain would be blocked. This project solves it with:

- **Local dev**: Vite's built-in proxy (`vite.config.js` → `server.proxy`)
- **Production**: Vercel's rewrite rules (`vercel.json`) route `/api/ckan/*` to `data.chhs.ca.gov`

Both are transparent to the app — it just fetches from `/api/ckan/datastore_search?...`.

## Project Structure

```
├── index.html          # Entry HTML
├── package.json
├── vite.config.js      # Vite config + dev proxy
├── vercel.json         # Production API proxy rewrites
└── src/
    ├── main.jsx        # React entry point
    └── App.jsx         # Main app (search, results, detail view)
```

## API Reference

### Facility search by field
```
GET /api/ckan/datastore_search?resource_id=7aed8063-cea7-4367-8651-c81643164ae0&filters={"FACILITY_CITY":"SACRAMENTO"}&limit=100
```

### Full-text facility search
```
GET /api/ckan/datastore_search?resource_id=7aed8063-cea7-4367-8651-c81643164ae0&q=KinderCare&limit=100
```

### Inspection report for a facility
```
GET https://www.ccld.dss.ca.gov/transparencyapi/api/FacilityReports?facNum=370808051&inx=0
```

### Facility detail page
```
https://www.ccld.dss.ca.gov/carefacilitysearch/FacDetail/370808051
```

## License

MIT
