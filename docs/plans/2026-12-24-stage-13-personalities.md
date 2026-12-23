# Stage 13: Personalities. Implementation Plan

**Goal:** eight personalities and the user's own file, chosen in Settings, applied at once to everything she says.

**Architecture:** `shared/personalities.ts` lists them; a sheet per type in `config/personalities/`; ready-made words per type in `src/main/personality/`; `Persona` hands out the current sheet, words and chat key; `MemoryKeeper.chatFor` starts the chat over when the key changes.

**Spec:** `docs/2026-12-24-personalities-design.md`. Branch `personalities` from `main` 7c4d691. Executed inline, TDD.

## Global constraints

- Replies stay English; no insults outside Tsundere; no flirting. No page text, user text or titles in the log.
- `SCHEMA_VERSION` stays 2. `%APPDATA%\neko-companion` and `config/settings.json` are never touched by Claude.
- Nothing from `models/live2d` or `work` in git.

## Review focus

- Switching while she is answering: the old reply stops and does not land in the new chat.
- Switching there and back: the first character does not get its old replies back.
- "Forget conversations" after a switch; a summary finishing after a switch.
- An unknown personality in settings.json; a missing or broken sheet; a broken own file.
- An older Mochi opening the memory afterwards.

## Tasks

1. **List and sheets.** `PERSONALITIES`, `BUILT_IN`, `isPersonality`, `HELLO`; `git mv config/character.md config/personalities/tsundere.md`, seven more; every sheet parses, has six examples with valid tags, up to 1800 characters. `Settings.personality`, default `tsundere`.
2. **Words.** `Words`, `said`, eight files, `WORDS`; tests: every event kind, placeholders only where the event has them, valid tags, Latin only, no insults outside tsundere, diary asides never say "you/he/she". `createNotices(words)` replaces `shared/notices.ts`; `LinePicker` takes a function; `event-lines.json` and its loader go.
3. **Current personality.** `Persona.sheet() / words() / hello() / key()`; `firstPersonality` for settings without the field.
4. **Chat.** store: table `chat(who, after_id)`, `chat()`, `startChat(who)`, `recentMessages(limit, after)`; keeper: `chatFor(who, hello)`, "said before" in `promptMemory`; `Conversation` asks `restart()` before every turn and canned line.
5. **Everything else she says.** notices in runner, voice, hotkey, reminders; mic trouble goes renderer → main; menu line; diary voice; `onIt` in the prompt.
6. **Settings.** field, `apply.personality`, tab with cards, `settings:faces`; release check, installer files, README.
7. **Proof.** `tool-check --personality`, switch trial on ornith, hidden window pictures and keys, all checks, decisions file.
