# Flutter: suggested checks

Commands the project already defines (`Makefile`, CI) come first. If the project uses FVM (`.fvmrc` or `.fvm/`), write `fvm flutter` and `fvm dart`.

**Light, run directly**
- `dart format --set-exit-if-changed .`
- `flutter analyze`
- `flutter test <path>`

**Heavy, always through `~/.courtside/bin/courtside run -- …`**
- `flutter build …`
- integration tests
- anything that starts an emulator or a simulator
