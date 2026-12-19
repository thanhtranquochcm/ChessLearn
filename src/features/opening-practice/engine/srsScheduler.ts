import type { UserNodeProgress } from "../types/opening.types";

export const OPENING_SRS_STORAGE_KEY = "tempo-opening-srs-v1";
const DAY_MS = 24 * 60 * 60 * 1000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): StorageLike | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

function isProgressRecord(value: unknown): value is Record<string, UserNodeProgress> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export class SrsScheduler {
  private readonly storage?: StorageLike;
  private readonly now: () => number;
  private memory: Record<string, UserNodeProgress> = {};

  constructor(storage: StorageLike | undefined = browserStorage(), now: () => number = Date.now) {
    this.storage = storage;
    this.now = now;
  }

  getAllProgress(): Record<string, UserNodeProgress> {
    if (!this.storage) return { ...this.memory };
    try {
      const parsed: unknown = JSON.parse(this.storage.getItem(OPENING_SRS_STORAGE_KEY) ?? "{}");
      return isProgressRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  recordReview(nodeId: string, quality: 1 | 3 | 4 | 5): UserNodeProgress {
    if (![1, 3, 4, 5].includes(quality)) throw new Error("Quality must be 1, 3, 4, or 5");
    const all = this.getAllProgress();
    const previous = all[nodeId];
    const now = this.now();
    let repetitions = previous?.repetitions ?? 0;
    let intervalDays = previous?.intervalDays ?? 0;
    let easeFactor = previous?.easeFactor ?? 2.5;
    let lapses = previous?.lapses ?? 0;
    easeFactor = Math.max(1.3, easeFactor + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
    if (quality < 3) {
      repetitions = 0;
      intervalDays = 1;
      lapses += 1;
    } else {
      repetitions += 1;
      intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.max(1, Math.round(intervalDays * easeFactor));
    }
    const progress: UserNodeProgress = {
      nodeId,
      repetitions,
      intervalDays,
      easeFactor,
      dueAt: now + intervalDays * DAY_MS,
      lastReviewedAt: now,
      lapses,
      lastQuality: quality,
    };
    all[nodeId] = progress;
    this.memory = all;
    try {
      this.storage?.setItem(OPENING_SRS_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Keep the in-memory result when browser storage is disabled or full.
    }
    return progress;
  }

  getDueNodes(openingId?: string): UserNodeProgress[] {
    const now = this.now();
    return Object.values(this.getAllProgress())
      .filter((item) => item.dueAt <= now && (!openingId || item.nodeId.startsWith(`${openingId}:`)))
      .sort((a, b) => a.dueAt - b.dueAt || a.nodeId.localeCompare(b.nodeId));
  }
}

export function isNodeMastered(progress?: UserNodeProgress): boolean {
  return !!progress && progress.repetitions >= 3 && progress.intervalDays >= 6;
}
