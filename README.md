# AdNet — Ads Manager

A single-file, Propeller Ads-inspired advertiser console for running Ad Campaigns, Email Marketing and Comment Marketing.

## Features
- Dashboard plus separate Campaigns, Email Marketing and Comment Marketing views
- Campaign wizard with CPM / CPC bidding, budgets, targeting and zone allow/block lists
- In-house offers and custom offers with auto-prelander
- Zone inventory with per-campaign delivery breakdowns
- Wallet, transaction ledger and conversion-payout crediting
- Separate admin console (`admin.html`) for campaign moderation, zone controls and account oversight
- Light / dark theme and a mobile app-style layout

## Run
Open `adnet.html` for the advertiser console, or `admin.html` for the admin console. Both share the same browser storage. No build step, no dependencies.

## Notes
- Campaign delivery is simulated locally.
- The public IP is looked up via ipify (location via ipwho.is); the device user ID is a persisted fingerprint-based ID.
- Data is stored in the browser's localStorage.
