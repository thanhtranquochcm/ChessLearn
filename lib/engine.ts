export const engineDifficulties = {
  beginner: { label: "Beginner", skill: 0, depth: 3 },
  intermediate: { label: "Intermediate", skill: 8, depth: 8 },
  advanced: { label: "Advanced", skill: 15, depth: 12 },
} as const;

export type EngineDifficulty = keyof typeof engineDifficulties;

export class EngineAdapter {
  private stop?: () => void;
  cancel() {
    this.stop?.();
  }
  async move(
    fen: string,
    difficulty: EngineDifficulty = "beginner",
  ): Promise<string> {
    this.cancel();
    const worker = new Worker("/stockfish-17.1-lite-single-03e3232.js");
    const settings = engineDifficulties[difficulty];
    let cancel: () => void;
    return new Promise<string>((resolve, reject) => {
      function finish(move?: string, error = new Error("Engine unavailable")) {
        clearTimeout(timer);
        worker.terminate();
        if (move) resolve(move);
        else reject(error);
      }
      const timer = setTimeout(() => finish(), 30000);
      this.stop = cancel = () =>
        finish(undefined, new DOMException("Cancelled", "AbortError"));
      worker.onerror = () => finish();
      worker.onmessage = ({ data }) => {
        if (data === "uciok") {
          worker.postMessage("setoption name Skill Level value " + settings.skill);
          worker.postMessage("isready");
        }
        if (data === "readyok") {
          worker.postMessage("position fen " + fen);
          worker.postMessage("go depth " + settings.depth);
        }
        if (data.startsWith("bestmove ")) finish(data.split(" ")[1]);
      };
      worker.postMessage("uci");
    }).finally(() => {
      if (this.stop === cancel) this.stop = undefined;
    }) as Promise<string>;
  }
}
