# Web: suggested checks

Scripts in the project's `package.json` and CI come first.

**Light, run directly**
- type check
- lint
- unit tests

**Heavy, always through `~/.courtside/bin/courtside run -- …`**
- production build
- Playwright
