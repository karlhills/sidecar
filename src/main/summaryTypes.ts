import type {
  AgentOutput,
  GenerateSummaryInput,
  Intent,
  PackBullet,
  PackFact,
  PromptEvent
} from '../shared/types';

export type { AgentOutput, GenerateSummaryInput, Intent, PackBullet, PackFact, PromptEvent };

export interface PackJson {
  name: string;
  root_path: string;
  goal: string;
}
