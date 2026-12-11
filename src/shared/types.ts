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

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
export type ChatFn = (messages: ChatMessage[], signal: AbortSignal) => AsyncIterable<string>;

export type ConversationEvent =
  | { type: 'emotion'; emotion: Emotion }
  | { type: 'text'; delta: string }
  | { type: 'done'; text: string }
  | { type: 'error'; message: string };
export type ReplyEvent = ConversationEvent & { requestId: number };

export interface OllamaSettings {
  host: string;
  model: string;
  keepAlive: string;
  disableThinking: boolean;
}
export interface Settings {
  vrmPath: string;
  userName: string;
  ollama: OllamaSettings;
}

export type VrmFileResult = { ok: true; data: Uint8Array } | { ok: false; error: string };