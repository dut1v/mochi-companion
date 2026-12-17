// Types the first-setup window shares between main and its page (the renderer cannot import src/main).

export type Gpu = { kind: 'nvidia'; name: string; vramMiB: number } | { kind: 'none' } | { kind: 'unknown' };

export interface Hardware {
  gpu: Gpu;
  ramMiB: number;
  /** Free space on the drive of the downloads folder; null when it could not be read. */
  freeDiskBytes: number | null;
}

export type PartId = 'ollama' | 'model' | 'voice' | 'whisper-small' | 'whisper-medium';

export interface Choice {
  chatModel: 'big' | 'small';
  voice: boolean;
}

export type Warning = 'no-nvidia' | 'small-gpu' | 'gpu-unknown' | 'low-ram';

export interface PlanItem {
  id: PartId;
  sizeBytes: number;
  present: boolean;
  /** Only on the 'model' item: the Ollama tag to pull. */
  model?: string;
}

export interface SetupPlan {
  items: PlanItem[];
  /** Bytes still to download (present parts are free). */
  totalBytes: number;
  /** totalBytes plus a safety margin; less free space than this blocks Start. */
  neededBytes: number;
  blocked: boolean;
  warnings: Warning[];
  whisperModel: 'small' | 'medium';
  nvidiaPackages: boolean;
}

export type ItemStatus = 'present' | 'waiting' | 'running' | 'done' | 'failed';

export interface ItemState {
  id: PartId;
  status: ItemStatus;
  done: number | null;
  total: number | null;
  phase: string;
  error: string | null;
}

export interface SetupView {
  hardware: Hardware | null;
  plan: SetupPlan | null;
  choice: Choice;
  running: boolean;
  finished: boolean;
  items: ItemState[];
}

/** What the page gets: the view plus whether "Restart Mochi" can work (not in the dev copy). */
export interface SetupPageState {
  view: SetupView;
  canRestart: boolean;
}
