<div align="center">
  <img src="branding/off-script.png" width="104" alt="Off Script icon">
  <h1>Off Script</h1>
  <p>Talk through a messy idea. Come back to clear notes, decisions and next steps.</p>
  <p><strong>Free to download · Local-first · No account required</strong></p>
  <p>
    <a href="https://github.com/asterxsk/off-script/releases"><img src="docs/badges/downloads.svg" width="89" alt="Downloads"></a>
    <a href="docs/guide.md"><img src="docs/badges/guide.svg" width="86" alt="User guide"></a>
    <a href="BUILD.md"><img src="docs/badges/build.svg" width="121" alt="Build from source"></a>
  </p>
</div>

## Phone

Capture a thought, review the key decisions, and confirm when you want a reminder.

<p align="center">
  <a href="docs/images/home.png"><img src="docs/images/home.png" width="32%" alt="Phone home with Quick idea, Meeting and bottom navigation"></a>
  <a href="docs/images/meeting.png"><img src="docs/images/meeting.png" width="32%" alt="Phone meeting notes with decisions and next steps"></a>
  <a href="docs/images/reminder.png"><img src="docs/images/reminder.png" width="32%" alt="Phone reminder review with a suggested time"></a>
</p>

## PC

Use the sidebar to switch between notes and reminders. Press **Ctrl + K** to search or **Ctrl + Alt + I** to start recording while the app has focus.

<p align="center">
  <a href="docs/images/pc/home.png"><img src="docs/images/pc/home.png" width="100%" alt="Desktop notes library with sidebar, recording controls and examples"></a>
  <a href="docs/images/pc/recording.png"><img src="docs/images/pc/recording.png" width="49%" alt="Typing in the desktop editor during a recording"></a>
  <a href="docs/images/pc/search.png"><img src="docs/images/pc/search.png" width="49%" alt="Desktop keyboard search showing a matching note"></a>
</p>

Off Script follows your system theme. Preview light mode on [phone](docs/images/home-light.png) or [PC](docs/images/pc/home-light.png).

## From a thought to a plan

- **Quick idea** starts recording with one tap. You can also type, pause and pick up where you left off.
- **Meeting** keeps your own words separate from the transcript. Review decisions and next steps, then follow a source link back to the conversation.
- **Reminders** pick up phrases like “I’ll send Priya the draft after lunch tomorrow.” Set your usual lunch time, check the suggestion and choose whether to save it.
- **Search and export** help you find old ideas, keep a Markdown copy or send an approved event to your calendar.

## What stays on your device

Recording, transcription and writing run locally. Your notes, recordings, reminders and city searches stay on your device. You can type and record immediately. For transcription and formatting, open **Settings → Offline models** and download the models once or import them from disk.

Downloads contact Hugging Face. Off Script checks the size and SHA-256 of each [model file](models.json). Once the models are installed, you can work offline. Sharing a file or handing an event to a calendar sends the content you choose to the receiving app.

Audio is deleted after successful transcription by default. You can keep it for playback in Settings. Local files rely on your device's access controls and have no additional app-level encryption.

## Try the v0.0.1 preview

| Platform | Getting started | Optional models |
| --- | --- | ---: |
| Windows x64 | Extract the whole archive and run `OffScript.exe` | 4.79 GB |
| Linux x64 | Extract the archive and run `./offscript` | 4.79 GB |
| Android 9+ ARM64 | [Download the signed APK](https://github.com/asterxsk/off-script/releases/download/v0.0.1/OffScript-v0.0.1-Android-arm64.apk) · [Build from source](BUILD.md#android-arm64) | 2.19 GB |

**Android** · The APK is signed by Wrong Turn. If you installed the earlier development build, [export your notes before switching](docs/guide.md#start).

This is an early preview. Review generated text and suggested times, and export important notes. The phone screenshots use the shared interface at a mobile viewport. PC screenshots come from the Linux launcher with example notes and a simulated microphone. See [test coverage](TESTS.md) and the [changelog](CHANGELOG.md).

## Contributing

[Get help](SUPPORT.md) or [report a bug or suggest a feature](https://github.com/asterxsk/off-script/issues/new/choose). To submit a change, see the [contributor guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). Report security issues [privately](SECURITY.md).

## License

<a href="LICENSE"><img src="docs/badges/license.svg" alt="MIT License"></a>

Off Script’s original code is available under the [MIT License](LICENSE). Third-party libraries, fonts, city data and optional model weights have their own [licenses and credits](licenses/NOTICE.txt).
