# Using Off Script

Off Script follows your system appearance. Use **Settings → Appearance** to choose Light or Dark, or switch back to System at any time.

## Start

- **Android** — Install the [Wrong Turn APK](https://github.com/asterxsk/off-script/releases/download/v0.0.1/OffScript-v0.0.1-Android-arm64.apk) on a compatible ARM64 phone running Android 9 or newer with a current Android System WebView. Grant microphone access to record. Long-press the launcher icon for Quick idea. Notification permission is separate. The old development build used a different signing key. Export your notes before uninstalling it. Uninstalling clears app data.
- **Windows** — Extract the entire archive and launch OffScript.exe from its folder. Keep the three DLLs beside it. This is a portable, unsigned build. It opens Edge in app mode when available and otherwise opens the default browser. Use a current Chromium-based browser. Downloading requires curl on the system path.
- **Linux** — Extract the archive, enter OffScript-Linux and run `./offscript`. Use a recent x86-64 distribution with glibc, libstdc++, libgomp, curl, xdg-open and a current browser. The notification adapter uses notify-send with action support. The test environment was Debian 13.
- **Desktop shortcuts** — With the app focused, press Ctrl + Alt + I for a quick recording or Ctrl + K to search. Desktop uses an authenticated loopback service on 127.0.0.1 port 39764. Keep a single editing window open. Closing the window leaves the service running for reminders. Use Settings → Quit Off Script to exit.

## Install the two local models

Open **Settings → Offline models**. Download both files or import the exact files listed in models.json. The links point to pinned publisher revisions. Allow additional space for recordings, temporary files and working memory. Downloading contacts Hugging Face. Notes, audio, reminder text and city searches stay on the device. The importer checks byte count and SHA-256 before installing. The engine checks again before inference. Use Reset after a checksum failure.

| Platform | Speech | Writing | Total download |
| --- | --- | --- | ---: |
| Android | TheWhisper Large V3 Turbo Q8_0 | Qwen3.5-2B Q4_K_M | 2.19 GB |
| Desktop | TheWhisper Large V3 Turbo F16 | HumanQwen3.5-4B Q5_K_M | 4.79 GB |

Recording and typing are available before setup. Open a saved recording and choose Transcribe recording after installing the speech model. Use Format notes after installing the writing model. Keep the app open while downloading or processing. The two libraries load sequentially. Never rename a different model to match the manifest.

## Try it

1. Start Quick idea or Meeting. Type in My notes while speaking. Pause, resume and stop. Personal notes remain separate from the transcript and generated text. Reopen a note to append audio or change its format.
2. Open Transcript for original segments and playback of retained recordings. If processing fails, reopen the note and retry. Audio is removed after successful transcription by default. Turn on Settings → Keep audio after transcription in advance to retain playback. Audio is mono 16 kHz PCM, about 115 MB per hour.
3. Use the arrows beside supported decisions and tasks to inspect their source. Proposed updates preserve handwritten notes and checked tasks. Verify suggested text, especially names and amounts, before relying on it.
4. Try a new note with “I’ll send Priya the draft after lunch tomorrow.” Review the suggestion. Select a city or skip it. Mumbai proposes 2 PM lunch and 2:30 PM after lunch. New York proposes 1 PM and 1:30 PM. Save the routine or use it once. Set a reminder only after reviewing title, date, time and zone.
5. Try “The demo is Friday from 3 to 4 PM.” Android can open an installed calendar editor, and both platforms can export an iCalendar file. Finish the event in the receiving app. Only the approved event fields are included. Previously exported events are independent of the source note.
6. Use the note menu for pin, lock, copy, Markdown export or delete. Settings can remove the bundled example notes without removing edited ones.

## Storage and limits

Android uses app-private files with backup disabled. Desktop uses the .offscript directory under LOCALAPPDATA on Windows or HOME on Linux. Files use ordinary device and user-account protections. There is no separate app password or application-level encryption. Deleting a note leaves scheduled reminders and calendar handoffs in place. Do not use this test build as the sole copy of important information or for critical alerts.

This iteration uses Kotlin with a local WebView, a JNI bridge, a Rust desktop launcher and a common HTML client. It does not use Compose, UniFFI or a fully native Rust widget layer. The Rust engine handles atomic local persistence, model verification and serialization, audio filtering and segment timing, source validation and time-zone checks. The shared client handles the editor, city search, meal presets, date parsing and suggestion state. It includes 34,306 adapted GeoNames city records. The reference time is anchored when the phrase is detected. Manual time-zone entry is available.

- English reminder detection is rule-based. It handles common dates, event ranges, corrections and meal phrases. It can miss more complex phrasing, split sentences, abbreviations, travel and multilingual references. Verify all dates. Local notifications depend on platform settings. Android uses AlarmManager with an approximate fallback. Windows uses a resident helper and a notification-area balloon. Linux uses a resident helper and notify-send. Desktop delivery requires the process to stay running. Overdue reminders appear on reopening.
- No Google sign-in, direct Google Calendar synchronization, Microsoft To Do or macOS EventKit integration is included. No macOS package is provided. No external account has been connected.
- Inference starts after Stop. This build does not run transcription concurrently with recording. The speech engine processes up to 30-second spans within two-minute read buffers. Reprocessing restarts a clip. Very long notes are summarized in batches and may repeat or miss cross-batch corrections. Transcript cleanup deliberately accepts punctuation and case edits only. Source matching blocks unsupported quotes but cannot guarantee correct interpretation or summary accuracy.
- Large recordings and inference can exhaust memory. Keep the app open during inference and use short clips for the first trials. Stale concurrent windows, interrupted transfers, phone lifecycle, alarm recovery and hour-long meetings require further validation.
- See the [validation record](../TESTS.md), [build instructions](../BUILD.md) and [third-party notices](../licenses/NOTICE.txt).

## Moving notes

In **Settings → Import and export**, choose **Export notes**. The Off Script JSON archive preserves note types, titles, text, plans, task completion, pins, locks and transcripts. Markdown is useful for reading in other apps. Individual notes also have **Export Markdown** in their menu. Exports skip untouched examples. Recordings, alarms, unaccepted proposals, models and settings stay on the original device. Choose a private location because exported files are unencrypted.

Choose **Import notes** to open a UTF-8 text file, Markdown file or Off Script archive up to 8 MB. Confirm before adding the notes. Markdown and text become individual editable notes. For a collection, use the JSON archive. Existing note IDs are skipped, including notes edited since export. Importing never replaces existing notes.

## Android updates

Open **Settings → App updates** to check manually or turn off automatic checks. By default the Android app checks the public GitHub release list when opened or resumed, at most once per day automatically. This includes preview releases. GitHub receives the network request without note content. Save any work, finish recording and tap **Download and install**. Android may ask you to allow installs from Off Script. Return to the app and confirm the system installer prompt. You can revoke that permission later in Android settings.
