# Mochi's sounds (optional)

By default Mochi makes no sound at all (`"mode": "silent"` in the `voice`
section of `config/settings.json`). Hearing (push-to-talk) works in every mode.

To give her sounds, set `"mode": "sounds"` and drop audio files into these
folders:

- `neutral`, `happy`, `annoyed`, `embarrassed`, `sad`, `surprised`, `sleepy`:
  every `.wav`, `.ogg` or `.mp3` file (up to 2 MiB) becomes one of that
  emotion's sounds. A reply plays one with some chance (higher for annoyed,
  surprised and embarrassed).
- `nya`: played when her reply says "nya" / "nyah".

A file with `purr` in its name keeps her mouth closed while it plays.
`helper/tools/prepare_sounds.py` can trim a recording and match its loudness.

Files you add here stay on your machine: only the `.gitkeep` placeholders and
this file are committed (see `.gitignore`).
