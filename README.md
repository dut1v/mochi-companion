# Mochi

[Русская версия](README.ru.md)

Mochi is a desktop companion: a drawn (Live2D) catgirl who lives on top of your windows, talks with you,
comments on what you do and can open apps and sites when you ask. Everything runs on your own PC,
with no cloud and no account. She speaks English.

This application was made using Live2D from Live2D Inc.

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
- **Right-click** her (or the tray icon) for her menu: **Outfits** (click a picture and she changes), **Her diary**, how often she
  talks on her own, **Silent for an hour**, **Hide her**, **Settings** and **Quit**.
- **Settings → Personality**: pick who she is. Tsundere, Deredere, Kuudere, Dandere, Himedere, Nemuidere, Onee-san, Chuunibyou,
  or **My own**, a text file where you describe her yourself. She changes at once and still remembers you.
- **Settings** save as you change them: your name, the talk key, ignored apps, games, the apps she opens, her memory and the downloads.
- **Her diary:** once a day is over, she writes a short page about it: what you played, how often you petted her, how late
  it got. A page can be torn out; Settings → Memory → **Burn it** erases it all.

## Privacy

Everything stays on your PC: Mochi does not send your conversations anywhere.
Her diary holds only counted facts (games, times, touches): no window titles, no conversations, no ignored apps.
She goes online only for the first-setup downloads and when you ask her to open a site or search for something.

## Uninstall

Windows Settings → Apps → Mochi → Uninstall. The uninstaller asks whether to delete her memory, settings and
downloaded parts (by default they are kept). Ollama is a separate program: remove it there too if you no longer need it.

## Build from source

- `Установить Mochi.cmd` (or `scripts\setup.ps1`) installs the developer setup on this PC.
- `npm.cmd run dev` runs Mochi from the sources.
- `npm.cmd run dist` builds `dist\Mochi-Setup-<version>.exe`. It needs both parts below.

The sources alone cannot show her. She needs Live2D's code, which its terms do not allow in this repository, and her
models, one per cut of clothes, which are not published separately. To add Live2D's code, download the **Cubism SDK for Web** yourself from
[Live2D's site](https://www.live2d.com/en/sdk/download/web/) (you accept their license there), leave the zip in
Downloads and run `npm.cmd run setup:cubism`. The models go into `models\live2d\mochi` (the knit vest) and
`models\live2d\mochi-dress`, `-sailor`, `-hoodie`, `-pinafore` and `-winter`; the main file of each must be called
`Mochi.model3.json`. The other colours of an outfit and the pictures for the Outfits window are in `models\live2d\looks`.
The installer also needs Live2D's logo for Settings → About: take it from [their logo page](https://www.live2d.jp/en/brand/) and put it, unchanged, at
`vendor\cubism\public\live2d-logo.png`.
One model is enough to run her, the installer needs them all. She relies on these models' own movements and faces, so another model
will not simply work.

See `docs/release-checklist.md` for the release steps.

## Licenses

- The code is under the MIT license (`LICENSE`).
- Mochi's models (by dut1v) and Live2D's code (Cubism Core and Framework, by Live2D Inc.) come only inside the installer
  and are not under the MIT license. The models may only be used as part of this program. Live2D's terms are in `resources\licenses\live2d` after installation.
- Live2D is a registered trademark of Live2D Inc.
- Third-party components and the models Mochi downloads: `THIRD_PARTY_NOTICES.md`.
