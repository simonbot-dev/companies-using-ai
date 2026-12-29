# Notes for whoever works on this next

- Collector runs on Neon project `orange-pond-12356756` (function `core`, triggers `daily-check` and `company-list`). Only `core/boot.mjs` is deployed by hand; everything else ships itself when `main` changes (workflow Code).
- Changing vendor names or merging record names: `site/vendors.mjs`. Never rename keys in `core/parse.mjs`, or the change log fills with false removals and additions.
- MCP server: Neon project `muddy-grass-10750126`, function `mcp`, bundle with `npm run bundle:mcp`. Config `PUBLIC=yes` switches it on. It has no database access on purpose.
- Going public: `config.json` `public: true` and `mcp` URL, repository public, Pages from branch `gh-pages`, run Daily with everything, then List MCP server.
- Imprint: table `setting`, key `imprint`, a JSON list of lines. Never put it in git. Without it nothing is published.
- Health: `data/meta.json` shows the last runs. `day` more than 3 days old means something is stuck.
