# Backend: suggested checks

Commands in the project's `Makefile`, package scripts and CI come first.

**Light, run directly**
- lint
- unit tests

**Heavy, always through `~/.courtside/bin/courtside run -- …`**
- integration tests that need a database
- `docker build`
