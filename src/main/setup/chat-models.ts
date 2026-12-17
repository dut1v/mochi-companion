/** A chat model the first-setup window can pull, with its download size for the window. */
export interface ChatModel {
  name: string;
  sizeBytes: number;
}

/** The model Mochi was built and tuned on. */
export const BIG_CHAT_MODEL: ChatModel = { name: 'ornith-1.5:9b', sizeBytes: 6_600_000_000 };

/** For PCs without a 6 GB NVIDIA card or with little RAM. Picked by a live check: docs/plans/2026-12-17-stage-9-model-pick.md. */
export const SMALL_CHAT_MODEL: ChatModel = { name: 'qwen3:4b-instruct', sizeBytes: 2_500_000_000 };
