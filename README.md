# Mochi

[Русская версия](README.ru.md)

Mochi is a desktop companion: a tsundere catgirl who lives on top of your windows, talks with you,
comments on what you do and can open apps and sites when you ask. Everything runs on your own PC,
with no cloud and no account. She speaks English.

## Requirements

- Windows 10 or 11, 64-bit.
- About 15 GB of free disk space (the chat model and the voice parts are downloaded at first setup).
- Recommended: an NVIDIA graphics card with 6 GB of memory or more, and 8 GB of RAM.
- A weaker PC works too: the setup picks a smaller model (it understands fewer commands).

## Install

1. Download `Mochi-Setup-<version>.exe` from the Releases page.
2. Run it. If Windows shows a blue "Windows protected your PC" window, click **More info → Run anyway**:
   the installer is not code-signed.
3. Go through the installer (no admin rights needed).
4. Mochi starts and opens the **first setup** window: it checks your PC and downloads what is missing
   (Ollama, her chat model and, if you want voice, the speech parts). Downloads resume where they stopped.

## How to use

- **Hold `` ` ``** (the key under Esc) and talk; release to send.
- **Double-click** Mochi to type to her.
- **Right-click** her (or the tray icon) for the menu: quiet mode, chattiness, **Setup…** (downloads),
  **Settings…** (your name, her model, ignored apps and more).

## Privacy

Everything stays on your PC: Mochi does not send your conversations anywhere.
She goes online only for the first-setup downloads and when you ask her to open a site or search for something.

## Uninstall

Windows Settings → Apps → Mochi → Uninstall. The uninstaller asks whether to delete her memory, settings and
downloaded parts (by default they are kept). Ollama is a separate program: remove it there too if you no longer need it.

## Build from source

- `Установить Mochi.cmd` (or `scripts\setup.ps1`) installs the developer setup on this PC.
- `npm.cmd run dev` runs Mochi from the sources.
- `npm.cmd run dist` builds `dist\Mochi-Setup-<version>.exe`. It needs your VRM model at `models\mochi.vrm`.

See `docs/release-checklist.md` for the release steps.

## Licenses

- The code is under the MIT license (`LICENSE`).
- Mochi's model (`models/mochi.vrm`) is by dut1v and has its own terms, written inside the file as its VRM license
  (any VRM viewer shows them). The MIT license does not cover it.
- Third-party components and the models Mochi downloads: `THIRD_PARTY_NOTICES.md`.
