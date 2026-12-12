# Sound credits

Short cat recordings for Mochi, taken from Wikimedia Commons. All of them are
used under their original licenses (CC0, Public domain, CC BY-SA); the author
and license of each source are listed below.

All files were processed with `helper/tools/prepare_sounds.py`: cut to the
range shown (seconds of the original file), mixed to mono, resampled to
48 kHz, 16-bit PCM WAV, 20 ms fades at both ends, loudness matched to the
reference clip (RMS), peak limited to -1 dBFS. Files whose gain would clip
stay quieter than the reference. Derived clips of CC BY-SA sources are shared
under the same license.

| File | Folder | Source | Author | License | Changes |
|---|---|---|---|---|---|
| cat-meow.wav | nya | [Meow of a Siamese cat - freemaster2.wav](https://commons.wikimedia.org/wiki/File:Meow_of_a_Siamese_cat_-_freemaster2.wav) | freemaster2 | CC0 | trimmed 0.10-1.20 s, mono 48 kHz, loudness matched |
| cat-meow-2.wav | nya | [Felis silvestris catus meows.ogg](https://commons.wikimedia.org/wiki/File:Felis_silvestris_catus_meows.ogg) | Tobias Puderer | CC BY-SA 3.0 | trimmed 0.50-1.50 s, mono 48 kHz, loudness matched |
| cat-meow-3.wav | nya | [Maullido de gata hembra joven.ogg](https://commons.wikimedia.org/wiki/File:Maullido_de_gata_hembra_joven.ogg) | George Miquilena | CC0 | trimmed 0.00-1.15 s, mono 48 kHz, loudness matched |
| cat-sad.wav | sad | [Meow of a pleading cat.oga](https://commons.wikimedia.org/wiki/File:Meow_of_a_pleading_cat.oga) | Heismark | Public domain | trimmed 0.25-1.60 s, mono 48 kHz, loudness matched |
| cat-sad-2.wav | sad | [Meow of a pleading cat.oga](https://commons.wikimedia.org/wiki/File:Meow_of_a_pleading_cat.oga) | Heismark | Public domain | trimmed 3.50-4.80 s, mono 48 kHz, loudness matched |
| cat-mew.wav | embarrassed | [Meow.ogg](https://commons.wikimedia.org/wiki/File:Meow.ogg) | Dan Crosby (Dcrosby) | CC BY-SA 3.0 | trimmed 0.05-0.75 s, mono 48 kHz, loudness matched |
| cat-mew-2.wav | embarrassed | [Felis silvestris catus.ogg](https://commons.wikimedia.org/wiki/File:Felis_silvestris_catus.ogg) | Jeanot | CC BY-SA 2.5 | trimmed 0.00-1.20 s, mono 48 kHz, loudness matched (peak limited) |
| cat-yelp.wav | surprised | [Felis silvestris catus meows.ogg](https://commons.wikimedia.org/wiki/File:Felis_silvestris_catus_meows.ogg) | Tobias Puderer | CC BY-SA 3.0 | trimmed 6.50-7.80 s, mono 48 kHz, loudness matched |
| cat-yelp-2.wav | surprised | [GettingOutImpatient.ogg](https://commons.wikimedia.org/wiki/File:GettingOutImpatient.ogg) | Heismark | Public domain | trimmed 4.65-5.50 s, mono 48 kHz, loudness matched (peak limited) |
| cat-purr.wav | happy | [Purring cat.oga](https://commons.wikimedia.org/wiki/File:Purring_cat.oga) | Mysid | Public domain | trimmed 1.70-3.70 s, mono 48 kHz, loudness matched (peak limited) |
| cat-purr-2.wav | happy | [Whiskers' purr.ogg](https://commons.wikimedia.org/wiki/File:Whiskers%27_purr.ogg) | Adam Cuerden | Public domain | trimmed 5.90-6.80 s, mono 48 kHz, loudness matched (peak limited) |
| cat-purr-sleepy.wav | sleepy | [Purring cat bertie.ogg](https://commons.wikimedia.org/wiki/File:Purring_cat_bertie.ogg) | jim_mowatt | Public domain | trimmed 0.70-2.70 s, mono 48 kHz, loudness matched |
| cat-drowsy-meow.wav | sleepy | [Black cat sound begging the foods.flac](https://commons.wikimedia.org/wiki/File:Black_cat_sound_begging_the_foods.flac) | 매일 누군가가 도둑맞을 때마다 (Wikimedia Commons user) | CC0 | trimmed 2.30-3.20 s, mono 48 kHz, loudness matched |

## How the folders work

Every `.wav`, `.ogg` or `.mp3` file (up to 2 MiB) in an emotion folder
(`neutral`, `happy`, `annoyed`, `embarrassed`, `sad`, `surprised`, `sleepy`)
becomes one of that emotion's sounds. `nya` holds the meows for "nya". A file
with `purr` in its name keeps the mouth closed while it plays. To add a sound,
drop a file into the folder.

## User's own file

`annoyed/hmph.wav` is the user's own recording. It is a plain copy of a file
from `voice-samples/`, it is not processed, and it lives only on the local
machine: it is not committed to git.

## What is in git

Only `cat-*` files, the `.gitkeep` placeholders and this file are committed
(see `.gitignore`). Anything else dropped into these folders stays local.
