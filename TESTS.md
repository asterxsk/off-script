# Validation record · v0.0.1 preview

## Executed

- Linux x86-64, Debian 13 cloud CPU, Rust 1.90, Chromium headless 145. The UI test ran the Rust loopback launcher with a fresh temporary user folder and a simulated microphone. It checked system light and dark mode changes, persistent manual overrides, the app icon and widths 320, 390, 600, 800 and 1280 px, recording, pause/resume, playback, typing while recording, reopen, search, tasks, Markdown export, reminder review, snooze, done, .ics export, Mumbai setup, one-time New York travel and model setup. The test monitored browser requests and saw only loopback and local data during these flows. It did not test the operating system in airplane mode.
- 23 JavaScript date and suggestion checks passed, including India and US examples, custom and fixed meal times, explicit overrides, midnight rollover, uncertainty, negatives, other owners, corrected times and daylight-saving gaps and overlaps. Three Rust tests passed for source checks, daylight-saving resolution and silence/chunk handling.
- Each of the four pinned model files was downloaded separately and loaded through the Linux C++ adapters after size and SHA-256 verification. Both speech files transcribed an 11-second sample from the pinned CrispASR test material into three segments, starting at 300, 3440 and 8320 ms. The phone model pair ran on Linux, not on phone hardware.
- The phone-weight smoke test completed in 39.50 seconds total on Linux, including a separate book-tracker writing example. The first-person promise appeared in the checklist with a matching source. The desktop cold speech request took 48.58 seconds for the 11-second sample. A separate desktop writing request for three short meeting lines took 31.51 seconds. It returned the blue-design decision, sample-sending task and tentative Friday reference with correct IDs. These single runs include model verification and loading. The inputs for writing and speech were different. No general quality or throughput claims follow from these short fixtures.
- Desktop speech in this CPU environment was slower than real time. The goal of a cleaned transcript in three minutes for 30 minutes of retained speech has not been demonstrated.
- Android Kotlin sources compiled against SDK 35. The ARM64 v0.0.1 APK (version code 2) includes the new appearance settings, icon and MIT notice. The native libraries were retained from the ARM64 preview. Their bytes and the current web assets were verified against the packaged files. Android signature scheme v3 verification passed with the self-issued Wrong Turn certificate. Physical device tests are pending. Windows x64 executable, native libraries and linked runtime were cross-compiled. The desktop archives include the required adjacent application libraries.

## Still open

Physical Android microphone capture, heat, memory, exact/approximate notification behavior, restart recovery and editor handoff need device trials. Windows requires a native launch and notification trial. Linux real microphone, calendar and desktop notification delivery need a graphical session. The two 30-minute benchmark protocols, phone performance, power and memory measurements, multilingual human transcripts, blind writing comparisons, alternative models, independent review, optional provider account flows and macOS coverage are outstanding.

## Android 0.0.3

- Verified an in-place update from the 0.0.2 ARM64 package on an Android 15 emulator. Both installs had the same app ID and original install time.
- The software emulator's System UI repeatedly stalled and its WebView 124 renderer exited during launch. The follow-up build installed successfully and offers a native Reopen dialog if the renderer exits. The status bar layout and recovery need confirmation on a phone.
- Mobile Chromium tests exercise touch interactions, switch persistence, Back, update prompts, archive round trips, duplicate imports and invalid files using a simulated Android bridge at widths from 320 to 740 CSS pixels.
- The JVM tests cover GitHub previews, missing APKs, older versions and foreign release URLs. A newer signed release is needed to test the complete live update flow.
