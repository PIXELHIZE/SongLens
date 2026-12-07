# SongLens

[한국어](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Français](README.fr.md)

Identify a song playing on Windows or macOS with a keyboard shortcut. Open the quick panel over a browser or game to see the title and artist, copy them, or open the song page. The app interface is in Korean.

## Get started

**Windows 10 or 11, x64.** Download the Windows executable from the [latest release](https://github.com/PIXELHIZE/SongLens/releases/latest). Keep it in the folder you intend to use and open it once. Play some music and press `Ctrl+Shift+Space`. SongLens starts in the system tray at your next sign-in. To turn this off, open **설정 → Windows 로그인 시 자동 시작**. If you move the executable, open it once from its new location.

**macOS 15 or later.** In the [latest release](https://github.com/PIXELHIZE/SongLens/releases/latest), choose the ZIP ending in `macOS-arm64.zip` for Apple silicon or `macOS-x64.zip` for Intel. You can check your chip in **Apple menu → About This Mac**. Unzip the archive, move **SongLens.app** to **Applications**, and open it. The Mac build is not notarized by Apple. If macOS blocks the first launch, review the app in **System Settings → Privacy & Security** and choose **Open Anyway**.

Play some music and press `Control+Shift+Space`. Allow SongLens to record **system audio** when prompted. If the app still hears silence after you grant permission, quit it from the menu bar and reopen it.

## Keyboard shortcuts

| Windows | macOS | Action |
| --- | --- | --- |
| `Alt+Space` | `Option+Space` | Show or hide the quick panel |
| `Ctrl+Shift+Space` | `Control+Shift+Space` | Open the panel and identify the song |
| `Enter` | `Return` | Start or cancel a search in the search view |
| `Esc` | `Esc` | Close the panel or leave settings |

Drag the top of the panel to move it. You can change both global shortcuts in the main window’s settings.

## How recognition works

SongLens creates an audio fingerprint and looks it up with Shazam. If the first excerpt produces no match, it listens to a longer passage. For live performances and covers, multilingual Whisper can transcribe the lyrics on your computer. SongLens searches Apple Music for candidates and checks their lyrics against LRCLIB. If that also fails, it listens to a fresh excerpt.

For Japanese lyrics, SongLens searches the Japanese catalog first and compares pronunciations across kanji and kana. When several artists share the same lyrics and the performance is ambiguous, the result shows just the song title.

## Lyrics model and privacy

The first lyrics search downloads a Whisper model of about 574 MB and stores it locally. In settings you can turn off lyric matching (**가사로 다시 찾기**) or choose the transcription language (**가사 인식 언어**).

SongLens captures audio only during a search. It sends audio fingerprints to Shazam, short lyric excerpts to Apple, and candidate titles and artists to LRCLIB. It deletes temporary transcription files when processing finishes.

## Run from source

Use Node.js 22.12 or later and an internet connection. Windows needs the [Microsoft Visual C++ x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist) for transcription. On a Mac, install the Xcode Command Line Tools and CMake for the first build of the transcription engine.

```sh
npm ci
npm start
```

On Windows PowerShell you can use `npm.cmd`. Run `npm test` for tests. Build on the target operating system with `npm run package:win` or `npm run package:mac`. Packages are written to `dist/`.

## License

SongLens source code is available under the MIT license. Libraries and fonts retain their own licenses. [MIT license](LICENSE) · [GSAP](https://gsap.com/standard-license/) · [Pretendard](assets/fonts/Pretendard-LICENSE.txt)
