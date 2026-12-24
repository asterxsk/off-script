# Contributing to Off Script

Small fixes, clearer setup instructions and tests for tricky reminder phrases are welcome. For larger changes, [open a feature request](https://github.com/asterxsk/off-script/issues/new/choose) first so others can weigh in.

Read the [code of conduct](CODE_OF_CONDUCT.md) and use the [security policy](SECURITY.md) for vulnerabilities.

## Where to start

| Area | Files |
| --- | --- |
| Shared phone and PC interface | `web/app.js`, `web/style.css`, `web/appearance.js` |
| Date phrases and city presets | `web/time.js`, `tests/time.cjs` |
| Local storage, validation and desktop launcher | `core/src/lib.rs`, `core/src/main.rs` |
| Android capture and notifications | `android/Main.kt`, `android/res/` |
| Speech and writing adapters | `native/`, `models.json` |

Fork the repository, clone your fork and create a branch from `main`. Run these checks from the project root with Node.js, Rust and Cargo installed.

```sh
node tests/time.cjs
cargo fmt --manifest-path core/Cargo.toml -- --check
cargo test --locked --lib --manifest-path core/Cargo.toml
```

For layout work, open `web/index.html` in a clean browser profile. This preview uses browser storage. Use the launcher to check desktop behavior.

## Run the desktop UI smoke test

The Linux test starts a temporary launcher profile, uses a simulated microphone and needs port 39764 available. It runs without downloading models or reading your notes.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
cargo build --locked --release --bin offscript --manifest-path core/Cargo.toml
python tests/ui.py
```

To use an existing Chromium installation, skip the browser download and set `CHROME` to its executable path. See [build instructions](BUILD.md) for native libraries, optional model tests and Android. [Test coverage](TESTS.md) lists outstanding device checks.

## Before opening a pull request

- Describe the user-visible change and how to reproduce it. Include regression tests when fixing behavior.
- For reminder changes, cover relevant dates, time zones and phrases. For layout changes, check both themes at phone and PC widths.
- Explain any new permission, network request or change to retention. Keep offline workflows usable.
- Use invented examples. Exclude real notes, recordings, model files, keys, tokens and build outputs. Preserve third-party notices.

Open a pull request against `main` and list the tests you ran. Contributions to Off Script’s code use the [MIT License](LICENSE).
