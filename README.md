<div align="center">
  <img src="branding/off-script.png" width="104" alt="Off Script icon">
  <h1>Off Script</h1>
  <p>Talk through a messy idea. Come back to clear notes, decisions and next steps.</p>
  <p><strong>Free to download · Local-first · No account required</strong></p>
  <p><a href="https://github.com/asterxsk/off-script/releases">Downloads</a> &nbsp; · &nbsp; <a href="docs/guide.md">User guide</a> &nbsp; · &nbsp; <a href="BUILD.md">Build from source</a></p>
</div>

<p align="center">
  <img src="docs/images/home.png" width="31%" alt="Dark home screen with Quick idea and Meeting">
  <img src="docs/images/meeting.png" width="31%" alt="Meeting notes with decisions and next steps">
  <img src="docs/images/reminder.png" width="31%" alt="Reviewing a suggested reminder before saving">
</p>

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
| Android 9+ (ARM64, ARMv7, x86, x86_64) | [Build from source](BUILD.md#android) | 2.19 GB |

Off Script follows your device theme. [Preview light mode](docs/images/home-light.png). Switch between **System**, **Light** and **Dark** in Settings. On desktop, use **Ctrl + K** to search and **Ctrl + Alt + I** to record while the app has focus.

This is an early preview. Review generated text and suggested times, and export important notes. The screenshots show example notes in the shared interface at a phone-sized viewport. For tested platforms, performance and remaining device checks, see the [validation record](TESTS.md).

[Third-party credits and model licenses](licenses/NOTICE.txt)
