# CLAUDE.md

Project rules for coding assistants and human contributors. This is a Gladys
Assistant **external integration** (Node 22+, ESM, no build step) built from the
official JavaScript template; its only runtime dependency is
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js).

## What it does

Reads the SiL Lausanne smart meter from the "Ma consommation" portal (Cube.js
`diamond-smart-data` backend, session-cookie auth obtained by an email/password
login or pasted by the user, data at D+1), turns the daily
per-tariff energies into cumulative indexes + cost, and publishes them to Gladys.

## Commands

```bash
npm install
npm test                 # node --test
npm run lint
npm run format:check     # as the CI runs it
npm run format           # fix in place
```

## Architecture

```
index.js                          SDK wiring only (handlers registered before connect())
src/config.js                     DEFAULT_CONFIG + normalization (mirrors the manifest)
src/sil.js                        SiL Cube.js driver: buildLoadUrl, fetchDaily, parseDailyRows
src/auth.js                       email/password login (F5 APM + IAM) + re-login session
src/energy.js                     pure accumulation: per-day kWh -> cumulative indexes + cost
src/state.js                      persistent totals + last day under /data
src/devices/meter.js              the device, the daily sync and the actions
src/devices/index.js              registry + poll dispatcher
gladys-assistant-integration.json manifest
docs/en.md, docs/fr.md            user documentation (bilingual, mandatory)
test/                             node --test
```

## Rules

- **External ids are forever.** Build them with `gladys.externalIds(type,
platformId)`; here `platformId` is the configured `meter_id`. Changing a
  feature key orphans its history.
- **Every feature carries `name`, `min`, `max`, `read_only`, `has_feedback`**
  (Gladys stores them NOT NULL). `test/devices.test.js` checks it against the
  SDK fake Gladys, which also validates category/type/unit.
- **The rootfs is read-only.** Write only under `/data`. **Never log the
  password, the cookie, a login request body, or any secret**, and never write
  them to `/data` (see `src/auth.js`, `src/sil.js`).
- **Data model.** Grid import/export go to `grid-sensor` (input-index /
  output-index). HP/HC detail uses `energy-sensor/index`. Cost uses
  `currency/decimal`. The native energy dashboard must take the grid
  input-index as the single consumption source — HP+HC are detail only, never a
  second consumption source (double counting).
- **Backfill** uses `publishStates` with `created_at` (≤ 100 states/request).
  Accumulation stops at the first missing day so a not-yet-available day is
  never skipped.
- **Bilingual** user-facing text (en + fr): manifest and docs kept in sync.
- **Versions** belong to the release workflow; `test/manifest.test.js` ties the
  manifest to the code and the package version.
