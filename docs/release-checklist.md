# Release checklist

## 1. Before the release

- [ ] The model `models/mochi.vrm` is re-exported from VRoid with the terms you want for everyone: anyone may use the
      avatar; violent, sexual and hateful use not allowed; your author name (see the installer design, section 9.1).
- [ ] `version` in `package.json` is raised (the installer is named after it: `Mochi-Setup-<version>.exe`).
- [ ] No personal data in the repository: search every tracked file **and the whole history** (`git log -p --all`)
      for your email and real name. Keep that search pattern outside the repository. If the history has a hit,
      rewrite those commits before the first push: a later commit that deletes the line does not remove it.
- [ ] The tracked `config/settings.json` holds factory values (the same as `config/settings.default.json`): it is
      the old developer settings file, and its history shows your fullscreen-app list and other choices.
- [ ] `npm.cmd test` passes.
- [ ] `npm.cmd run dist` builds `dist\Mochi-Setup-<version>.exe` (it stops with a clear message when the model,
      `LICENSE` or clean factory settings are missing).

## 2. Check in Windows Sandbox (a clean PC)

- [ ] Turn on the Windows feature "Windows Sandbox" (Windows Pro; needs a restart once).
- [ ] Fix the project path inside `scripts\sandbox\mochi-test.wsb`, then open the file: the project's `dist` folder
      appears in the sandbox desktop, read-only.
- [ ] Install from it, go through the first-setup window (the sandbox has no NVIDIA card: the smaller model is
      preselected and the window warns about it), then uninstall.
- [ ] On the way: press Stop during each phase (downloading, installing Ollama, the model, voice) and then Retry;
      close the window mid-download, reopen it from the menu and Start again.
- [ ] Untick "Voice" when Ollama and the model are already there: the button says **Apply**, and after it the
      window no longer opens by itself at start.
- [ ] Press **Later** on a clean sandbox and type to her: the bubble sends you to right-click → **Setup…**.

## 3. Check on your own PC

- [ ] Install over the developer copy: her memory and settings are still there.

## 4. Publish on GitHub

- [ ] Create the repository.
- [ ] `git push`.
- [ ] Releases → new release with the tag `v<version>`.
- [ ] Attach `Mochi-Setup-<version>.exe`.
- [ ] Description: from `README.md` (install, requirements, the "Run anyway" note).

## 5. After publishing

- [ ] Download the file from the release page and check that it matches the one you built:
      `Get-FileHash .\Mochi-Setup-<version>.exe` on both gives the same SHA256.
