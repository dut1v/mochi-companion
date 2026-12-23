import type { Outfit } from './outfits';
import type { BuiltIn, Personality } from './personalities';

export const EMOTIONS = ['neutral', 'happy', 'annoyed', 'embarrassed', 'sad', 'surprised', 'sleepy'] as const;
export type Emotion = (typeof EMOTIONS)[number];

export interface Point {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}
/** A tool call that ran in a turn, with the text it returned (never image data). */
export interface ToolRecord {
  name: string;
  args: Record<string, unknown>;
  result: string;
}
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /** Base64 JPEG, for the current turn only. */
  images?: string[];
  /** On assistant messages. */
  toolCalls?: ToolCall[];
  /** On tool messages. */
  toolName?: string;
}
/** JSON schema of the arguments object. */
export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}
export type ChatChunk = { type: 'text'; delta: string } | { type: 'tool-calls'; calls: ToolCall[] };
export type ChatFn = (messages: ChatMessage[], signal: AbortSignal, opts?: { tools?: ToolSchema[] }) => AsyncIterable<ChatChunk>;

export type ConversationEvent =
  | { type: 'emotion'; emotion: Emotion }
  | { type: 'text'; delta: string }
  | { type: 'done'; text: string }
  | { type: 'error'; message: string };
export type SpeechEvent = { type: 'audio'; seq: number; wav: Uint8Array; mouth?: boolean } | { type: 'speech-end'; count: number };
/** First event of a turn that Mochi starts herself (a reaction to something on the PC). `greet`: the line says hello. */
export type TurnStartEvent = { type: 'start'; greet?: true };
/** Main ended the turn before its reply was over: nothing more comes. */
export type TurnCutEvent = { type: 'cut' };
export type ReplyEvent = (ConversationEvent | SpeechEvent | TurnStartEvent | TurnCutEvent) & { requestId: number };
/** Why nothing came of listening: no microphone, or only silence. */
export type ListenTrouble = 'mic' | 'heardNothing';

/** A ready-made reply line (used instead of asking the model). */
export interface CannedLine {
  emotion: Emotion;
  text: string;
}

export interface OllamaSettings {
  host: string;
  model: string;
  keepAlive: string;
  disableThinking: boolean;
}
/** silent: no sound at all (default); sounds: emotion clips from resources/sounds; speech: Kokoro TTS. Hearing works in every mode. */
export type VoiceMode = 'silent' | 'sounds' | 'speech';
export interface VoiceSettings {
  enabled: boolean;
  mode: VoiceMode;
  port: number;
  voice: string;
  speed: number;
  volume: number;
  hotkey: string;
  whisperModel: string;
  silenceMs: number;
}
export type Chattiness = 'quiet' | 'normal' | 'chatty';
export interface EventsSettings {
  enabled: boolean;
  chattiness: Chattiness;
  ignoreApps: string[];
  ignoreTitleWords: string[];
  longSessionHours: number;
}
export interface QuietSettings {
  autoFullscreen: boolean;
  games: string[];
  /** Exe names whose fullscreen-sized window never counts as fullscreen (e.g. a browser that fills the monitor). */
  ignoreFullscreenApps: string[];
}
export interface ToolsSettings {
  enabled: boolean;
  searchUrl: string;
  /** Display name -> absolute path of an .exe or .lnk. */
  extraApps: Record<string, string>;
}
export interface Settings {
  userName: string;
  outfit: Outfit;
  personality: Personality;
  ollama: OllamaSettings;
  voice: VoiceSettings;
  events: EventsSettings;
  quiet: QuietSettings;
  tools: ToolsSettings;
}

export interface SttResult {
  text: string;
  language: string;
  ms: number;
}
export interface HelperHealth {
  service: 'neko-helper';
  version: number;
  tts: { ready: boolean; error: string | null };
  stt: { ready: boolean; device: string | null; model: string | null; loaded?: boolean; error: string | null };
}
export interface Notice {
  text: string;
  emotion: Emotion;
  /** Stay on screen at least this long (ms). */
  holdMs?: number;
}
export interface VoiceConfig {
  enabled: boolean;
  volume: number;
  silenceMs: number;
}

/** What the overlay page needs to show her: the model's files by path inside its folder, with '/'. */
export type BodyFilesResult = { ok: true; files: Record<string, Uint8Array> } | { ok: false; error: string };
export type MenuPlace = 'outfits' | 'diary' | 'settings';
/** What her menu shows. */
export interface MenuView {
  /** Her words at the top. */
  line: string;
  outfit: { name: string; picture: Uint8Array | null };
  newPage: boolean;
  chattiness: Chattiness;
  /** '22:40': when her silence ends; null: she is not silent. */
  silentUntil: string | null;
  /** 'locked': she hides by herself, because something fills the screen or a game runs. */
  hidden: 'no' | 'yes' | 'locked';
  /** null: she makes no sounds. */
  mute: { label: string; on: boolean } | null;
}
export type MenuCommand =
  | { do: 'talk'; how: Chattiness }
  | { do: 'silent' | 'hide' | 'mute'; on: boolean }
  | { do: 'open'; what: MenuPlace }
  | { do: 'quit' };
/** What the Outfits window shows: only what this copy has. */
export interface OutfitsView {
  wearing: Outfit;
  /** `picture` is a PNG, or null when there is none for it. */
  outfits: { id: Outfit; name: string; picture: Uint8Array | null }[];
}
/** Everything the settings window edits (autostart lives in the Windows registry, not settings.json). */
export interface SettingsForm {
  userName: string;
  /** Picked in the Outfits window; the settings page leaves it as it is. */
  outfit: Outfit;
  personality: Personality;
  chattiness: Chattiness;
  eventsEnabled: boolean;
  ignoreApps: string[];
  ignoreTitleWords: string[];
  longSessionHours: number;
  games: string[];
  ignoreFullscreenApps: string[];
  autoFullscreen: boolean;
  toolsEnabled: boolean;
  searchUrl: string;
  extraApps: Record<string, string>;
  autostart: boolean;
}
export type SettingsField = keyof SettingsForm;
export type SettingsPatch = Partial<SettingsForm>;
export interface MemoryCounts {
  messages: number;
  facts: number;
  pages: number; // of her diary
  persistent: boolean;
}
/** Her face for the card of a personality (PNG); a copy without the pictures has none. */
export type Faces = Partial<Record<BuiltIn, Uint8Array>>;
/** What the settings window can make her forget. */
export type MemoryKind = 'conversation' | 'facts' | 'diary';
export interface SettingsView {
  form: SettingsForm;
  /** Listening is on at all: without it there is no key to talk. */
  voice: boolean;
  hotkey: string | null;
  memory: MemoryCounts;
  canRestart: boolean;
}
/** A program chosen in the "Open file" window for the list of apps she can open. */
export interface PickedProgram {
  name: string;
  path: string;
}
export type SaveResult =
  | { ok: true; restartNeeded: boolean; warning?: string }
  | { ok: false; errors: Partial<Record<SettingsField, string>>; message?: string };

/** Her diary as its window shows it: pages from the oldest to the newest. */
export interface DiaryView {
  pages: { day: string; text: string }[]; // day: 'YYYY-MM-DD'
  /** A past day she has not written about yet, or null. */
  waiting: string | null;
  /** false: the file cannot be used, new pages are lost at exit. */
  persistent: boolean;
}

/** A touch the renderer reports to main so Mochi may answer in words. */
export type TouchReport = { kind: 'pet' } | { kind: 'poke'; where: 'head' | 'body'; count: number };
