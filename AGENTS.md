# Fog of War steering

- `main` is production. Never push or merge to `main` without Jonathan's explicit approval; production releases are batched `dev` -> `main` promotions he calls.
- `dev` is the integration branch. Feature/fix branches come off `dev`; pull requests target `dev` (stacked PRs target the previous branch and note retarget order).
- This repository is public. Keep PR/issue text generic, and never commit secrets, credentials, tokens, signed URLs, `.env` files, or private infrastructure details. Configuration comes from environment variables (see README).
- Bots are labeled and secret-blind: a bot must only ever receive the same fog-filtered view a human player in its seat would receive. Spectators are fogged unless the host opts into open spectating.
- No pay-to-win mechanics. Paid features, if any, are customization/convenience only, and charging stays gated until Jonathan approves launch.
- Local test gate before opening a PR: `npm install`, `npm run build`, `npm test`. Add tests for game rules, visibility filtering, validation, and socket flows you touch.
- Guest drop-in play must keep working without an account.
