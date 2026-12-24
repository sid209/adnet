# AdNet — Ads Manager

A modern advertiser console and standalone admin console with cross-device account sync.

## Run locally

```sh
npm start
```

Open:
- Advertiser dashboard: http://localhost:8080/adnet.html
- Admin dashboard: http://localhost:8080/admin.html

## Cross-device architecture

The Node server persists accounts and platform state in `data/platform.json`:
- `POST /api/accounts/upsert` — register or update a device account
- `GET /api/accounts` — list all registered accounts
- `POST /api/state` — store shared platform state
- `GET /api/state` — retrieve shared platform state

The advertiser dashboard registers its unique device ID on load. The admin dashboard polls the account/state APIs every 15 seconds and shows all registered devices.

## Tests

```sh
npm test
npm run test:admin
```

`test-cross-device.js` opens iPhone, Android and Desktop browser contexts and verifies unique IDs, server registration and repeat-open stability.
