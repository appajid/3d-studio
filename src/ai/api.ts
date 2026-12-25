import type { RecoveryInfo } from "../desktop/recovery";
import type { Project } from "../create/design";
import type { AiImage, AiModel, AiProviderId } from "./providers";

export type AiSetup = { provider: AiProviderId; key: string; address?: string };
/** `model` and `insteadOf` are given only when a backup model answered. */
export type AiAnswer = { text: string; model?: string; insteadOf?: string };
export type AiSettings = {
  active?: AiProviderId;
  connections: { provider: AiProviderId; model: string; models: AiModel[]; address?: string; remembered: boolean }[];
};
export interface AiBridge {
  aiSettings(): Promise<AiSettings>;
  connectAi(setup: AiSetup): Promise<AiSettings>;
  chooseAiModel(provider: AiProviderId, model: string): Promise<AiSettings>;
  forgetAi(provider: AiProviderId): Promise<AiSettings>;
  openAiKeyPage(provider: AiProviderId): Promise<void>;
  askAi(request: { id: string; instructions: string; text: string; image?: AiImage }): Promise<AiAnswer>;
  cancelAi(id: string): Promise<void>;
}
export interface RecoveryBridge {
  pendingRecovery(): Promise<RecoveryInfo | null>;
  restoreRecovery(): Promise<Project>;
  clearRecovery(): Promise<void>;
  saveRecovery(project: Project, fileName?: string): Promise<boolean>;
  reloadWindow(): Promise<void>;
}
