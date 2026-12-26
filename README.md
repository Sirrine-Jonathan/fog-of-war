# Fog of War

A real-time multiplayer strategy game. Expand your territory, capture cities and lookout towers, and eliminate opponents by capturing their capitals, all while the fog of war hides most of the map.

Fog of War is free to play, with every game feature available to guests and free accounts. The free version may show ads in the lobby and between matches (never during a live match); ads are switched off during the beta. A paid "Remove ads" option may come later, but it is not available yet, nothing is being charged, and there is no pay-to-win.

**Play:** https://fog-of-war-c771d20fa90e.herokuapp.com/

## Features

- **Quick match vs bots:** Jump into a match against labeled bots.
- **Private rooms:** Play with friends in a private room.
- **Tutorial:** Learn the game in a guided tutorial, plus a [how to play](public/how-to-play.html) guide.
- **Guest play:** Play right away without an account.
- **Optional accounts:** Create an account with email and password to keep your stats and match history. Accounts can be deleted.
- **Chat with report and block:** Talk with other players, and report or block anyone who breaks the [Code of Conduct](public/conduct.html).
- **Consent-gated analytics:** Analytics are off by default. They only run if configured on the server and the player consents, and events do not include usernames or email addresses.
- **Keyboard play:** Play with the keyboard as well as mouse and touch. See the [controls guide](public/controls.html).

## How it works

- Your capital and captured cities produce armies over time.
- Expand into neutral tiles and attack enemy territory. The larger force wins a fight.
- You only see your own tiles and the area around them. Lookout towers extend your vision.
- Mountains are impassable. Losing your capital eliminates you. Last player standing wins.

## Local development

Requirements: Node.js 18 or newer.

```bash
git clone https://github.com/Sirrine-Jonathan/fog-of-war.git
cd fog-of-war
npm install
npm run dev
```

Then open http://localhost:3000 (or the port set in `PORT`).

### Commands

```bash
npm run dev     # Start the development server
npm run build   # Build TypeScript into dist/
npm start       # Run the production server from dist/
npm test        # Run the test suite
```

Before opening a pull request, run `npm install`, `npm run build`, and `npm test`.

## Configuration

Configuration comes from environment variables. Never commit secrets or a `.env` file.

| Variable | Purpose |
| --- | --- |
| `PORT` | Port the server listens on. |
| `DATABASE_URL` | Database connection string for accounts, stats, and match history. |
| `SESSION_SECRET` | Secret used to sign account sessions. Use a long random value in production. |
| `POSTHOG_KEY` | PostHog analytics key. Analytics only run when this is set and the player has consented. Leave unset to keep analytics off. |
| `ADS_ENABLED` | Freemium ad slots. Default off (unset or anything other than `true`): no ad slot is rendered at all, which is the beta state. Set to `true` to show the labeled placeholder slot on the landing/lobby and between-matches/results screens for guests and free accounts. Accounts with the `remove_ads` flag (migration `002_remove_ads.sql`) never see slots. No ad network is integrated and slots never appear in the live-match HUD. |
| `FOG_DEV_TOOLS` | Local development only. When `true` and `NODE_ENV` is not `production`, enables `POST /api/dev/remove-ads` so a signed-in developer can flip their own remove-ads flag to verify the hidden-slot state. Never set this in production; it is hard-disabled there. |

Guest play works without an account. Accounts are optional and add stats and match history. Analytics are consent-gated and default off: no analytics events are sent unless `POSTHOG_KEY` is configured and the player opts in.

Ads are gated the same way: `ADS_ENABLED` defaults off and no slot renders. When enabled, the slot is a labeled placeholder (no ad network, no advertising cookies, nothing sent to an advertiser) shown only outside live matches, with a "Remove ads" affordance beside it. The remove-ads purchase is not available yet; the account flag exists so the hidden state can be verified locally.

## Branches

- `dev` is the integration branch. Feature and fix branches come off `dev`, and pull requests target `dev`.
- `main` is production. Releases are batched `dev` to `main` promotions, approved before merging. Do not push or merge to `main` without that approval.

## Technology

- Backend: Node.js, TypeScript, Express, Socket.IO
- Frontend: Vanilla JavaScript, HTML5 Canvas
- Deployment: Heroku

## Legal and policies

- [Terms of Service](public/terms.html) (`/terms` on the site)
- [Privacy Policy](public/privacy.html) (`/privacy`)
- [Refund Policy](public/refund.html) (`/refund`)
- [Code of Conduct](public/conduct.html) (`/conduct`)
- [Credits and attribution](public/credits.html) (`/credits`)

## License

MIT License. See the [LICENSE](LICENSE) file for details. Sound effects and icons keep their own licenses, listed on the [credits page](public/credits.html).

## Support

- Email: sirrineprogramming@gmail.com
- GitHub: https://github.com/Sirrine-Jonathan/fog-of-war
- Issues: https://github.com/Sirrine-Jonathan/fog-of-war/issues
