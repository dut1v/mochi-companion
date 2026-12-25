# Release checklist

## 1. Before the release

- [ ] `version` in `package.json` is raised (the installer is named after it: `Mochi-Setup-<version>.exe`).
- [ ] No personal data in the repository: search every tracked file **and the whole history** (`git log -p --all`)
      for your email and real name. Keep that search pattern outside the repository. If the history has a hit,
      rewrite those commits before the first push: a later commit that deletes the line does not remove it.
- [ ] `git ls-files config/settings.json` prints nothing: your settings are personal and stay out of git (the
      installer ships only `config/settings.default.json`).
- [ ] Mochi is ready to be drawn: `npm.cmd run setup:cubism` was run on the current Cubism SDK for Web, and her models are
      unpacked in `models/live2d/mochi` (vest) and `models/live2d/mochi-<cut>` (dress, sailor, hoodie, pinafore, winter),
      with the other colours and the cards in `models/live2d/looks`.
- [ ] Nothing of Live2D is in git: `git ls-files vendor models/live2d work "*.moc3" "*cubismcore*"` and
      `git log --all --stat -- vendor models/live2d work "*.moc3" "*cubismcore*"` both print nothing.
- [ ] Live2D's official logo, unchanged, is at `vendor/cubism/public/live2d-logo.png` and shows in Settings → About; the
      description of the release says "Live2D". What is settled and what is not: `docs/plans/2026-12-22-stage-10-decisions.md`,
      "Лицензия Live2D".
- [ ] `npm.cmd run check:live2d` says `ok` (it goes through every outfit).
- [ ] `npm.cmd test` passes.
- [ ] `npm.cmd run dist` builds `dist\Mochi-Setup-<version>.exe` (it stops with a clear message when one of her outfits,
      Live2D's code or license texts, `LICENSE` or clean factory settings are missing).

## 2. Check in Windows Sandbox (a clean PC)

- [ ] Turn on the Windows feature "Windows Sandbox" (Windows Pro; needs a restart once).
- [ ] Fix the project path inside `scripts\sandbox\mochi-test.wsb`, then open the file: the project's `dist` folder
      appears in the sandbox desktop, read-only.
- [ ] Install from it, go through the first-setup window (the sandbox has no NVIDIA card: the smaller model is
      preselected and the window warns about it), then uninstall.
- [ ] On the way: press Stop during each phase (downloading, installing Ollama, the model, voice) and then Retry;
      close the window mid-download, reopen it from Settings → Downloads and Start again.
- [ ] Switch talking off when Ollama and the model are already there: the button says **Apply**, and after it the
      window no longer opens by itself at start.
- [ ] Press **Later** on a clean sandbox and type to her: the bubble sends you to Settings → **Downloads**.

## 3. Check on your own PC

- [ ] Install over the developer copy: her memory and settings are still there.
- [ ] Install over version 1.0.1, which had the 3D Mochi: the drawn one appears, with the same memory and settings.

## 4. Publish on GitHub

- [ ] Create the repository.
- [ ] `git push`.
- [ ] Releases → new release with the tag `v<version>`.
- [ ] Attach `Mochi-Setup-<version>.exe`.
- [ ] Description: from `README.md` (install, requirements, the "Run anyway" note).

## 5. After publishing

- [ ] Download the file from the release page and check that it matches the one you built:
      `Get-FileHash .\Mochi-Setup-<version>.exe` on both gives the same SHA256.
