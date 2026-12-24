# Other stacks: suggested checks

Use the commands the project defines in its `Makefile`, package scripts or CI.

- Lint, type checks and unit tests are light. Run them directly.
- Full builds, integration tests, containers, emulators and simulators are heavy. Always run them through `~/.courtside/bin/courtside run -- …`
