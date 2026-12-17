# The smaller chat model (plan 7, Task 5)

Who gets it: PCs without an NVIDIA card with at least 6 GB of memory, or with less than 8 GB of RAM.
The setup window picks it for them; anyone can switch.

Before the check only `ornith-1.5:9b` was installed. Every candidate below was pulled for the check and removed after it.

## Results

`tool-check --runs 3` (15 prompts that need a tool, 3 that must not call one). The plan's bar: at least 14 of 15 in
every run, and no tool call on the 3 small-talk prompts. `compare-models`: 5 replies per model, with the emotion
tag first and English without Cyrillic. Times are on this PC (RTX card); weak PCs are slower for every model.

| Model | Size | Tool prompts (3 runs) | Small talk clean | Emotion tag | English | Avg reply |
|---|---|---|---|---|---|---|
| ornith-1.5:9b (the main one, for reference) | 6.6 GB | passes | 3/3 | 5/5 | 5/5 | 767 ms |
| qwen3.5:4b | 3.3 GB | 12, 12, 13 | 2, 3, 2 | **3/5** | 5/5 | 615 ms |
| granite4:3b | 2.1 GB | 15, 15, 15 | **1, 1, 1** | 5/5 | 5/5 | 255 ms |
| llama3.2:3b | 2.0 GB | 15, 15, 15 | **0, 0, 0** | 5/5 | 5/5 | 303 ms |
| **qwen3:4b-instruct** | 2.5 GB | 8, 8, 8 | 3, 3, 3 | 5/5 | 5/5 | 394 ms |
| ministral-3:3b | 3.0 GB | 2, 0, 2 | 3, 3, 3 | 5/5 | 5/5 | 424 ms |
| phi4-mini | 2.5 GB | 1, 0, 1 | 3, 3, 3 | 5/5 | 5/5 | 311 ms |

What the false calls were: llama3.2 and granite4 ran a web search on "tell a joke" and tried to open an app on
"shut down the PC"; llama3.2 also searched on "how are you". qwen3.5 asked for the system status on small talk.

## Choice: `qwen3:4b-instruct`

No candidate meets the bar. Of the two halves of criterion 1, false calls were ranked worse than missed ones: a missed
command means she only talks and the user can ask again or switch to the main model; a false call opens a browser or an
app on the user's PC that nobody asked for. Among the models that never made a false call, qwen3:4b-instruct does the
most commands (open apps and sites, timers, volume, status) and keeps the character and the tags.

What it misses: open/search phrased as a statement ("Открою YouTube!"), recipe search, reminders, next track.
The setup window says so next to the choice: "smaller (for weaker PCs, worse at commands)".
