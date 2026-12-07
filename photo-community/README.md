# LegacyFlight Photo Library

The Worker serves the gallery and uploader, Roblox account registration, votes, and comments. Users are identified by their Roblox ID. Aircraft configurations come from the game catalog. The tracker ranks photos by votes and then by newest upload, using the exact game aircraft variant and livery.

## Cloudflare and Roblox setup

1. Authenticate Wrangler to the intended Cloudflare account and run `npx wrangler deploy` from this directory. The configuration names the D1 database `lftracker-photos` and the private R2 bucket `lftracker-photo-library`. Enable R2 on the account if needed. If using existing resources, set their IDs or names in `wrangler.toml`.
2. Run `npx wrangler d1 migrations apply lftracker-photos --remote`, then confirm the gallery loads on the Worker’s HTTPS origin.
3. In the Roblox Creator Dashboard, register a confidential OAuth app. Select `openid` and `profile`. For the existing `lftracker-photos.sfsperseverance.workers.dev` Worker, register `https://sfsperseverance.github.io/lftracker/photos/auth/callback.html`. This callback returns to the Worker, where state and PKCE are verified. For other deployments, use the Worker’s HTTPS origin plus `/auth/callback` or set `ROBLOX_REDIRECT_URI` explicitly. Submit the Roblox app for review before opening registration to the public.
4. Save `PHOTO_ORIGIN`, `ROBLOX_CLIENT_ID`, and `ROBLOX_CLIENT_SECRET` with `npx wrangler secret put NAME` in the same Worker. The Worker never exposes or stores Roblox access tokens beyond the sign-in exchange.
5. Set `PHOTO_COMMUNITY_ORIGIN` in `web/photo-community-config.js` to the Worker’s HTTPS origin and deploy GitHub Pages. The tracker can then display up to five ranked photos per aircraft and livery. The existing tracker upload route forwards to the new library. Existing legacy photos remain available as a fallback whenever no ranked photo is available.
6. Open the live Roblox place's `ServerScriptService.Scripts.LFTrackerService` and ensure its `airline` telemetry field carries `tostring(v:GetAttribute("Livery") or "Generic")`. This preserves compatibility with the current flight API. Older game servers can be matched by callsign only when their catalog match is unique.

Run `node --test worker.test.mjs` with Node.js 24 to test the Worker against SQLite and simulated R2 and Roblox responses. Real Roblox authorization and Cloudflare permissions need a live deployment check.

## Flight trails

The scheduled Worker listens to the live flight feed independently of browser tabs. It stores position, altitude, aircraft ID and server ID for 24 hours in D1. The tracker loads recorded points for the selected aircraft and combines them with its current live trail. Apply the D1 migrations before deploying the Worker, and check the scheduled Worker when bringing up a new environment. The recorder can only retain telemetry observed after it goes live.
