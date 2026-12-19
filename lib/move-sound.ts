export type MoveSound = "move" | "capture" | "check" | "mate";

let audio: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audio) {
    try {
      audio = new AudioContext();
    } catch {
      return null;
    }
  }
  return audio;
}

// Short synthesized tones keep move feedback offline and license-free.
function tone(
  context: AudioContext,
  start: number,
  from: number,
  to: number,
  length: number,
  volume: number,
  type: OscillatorType = "sine",
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + length + 0.02);
}

export function playMoveSound(kind: MoveSound = "move") {
  const context = audioContext();
  if (!context) return;
  if (context.state === "suspended") void context.resume().catch(() => {});
  const start = context.currentTime + 0.005;
  switch (kind) {
    case "capture":
      tone(context, start, 210, 90, 0.09, 0.11, "triangle");
      break;
    case "check":
      tone(context, start, 740, 740, 0.06, 0.06);
      tone(context, start + 0.08, 990, 990, 0.07, 0.055);
      break;
    case "mate":
      [523.25, 659.25, 783.99].forEach((frequency, index) =>
        tone(context, start + index * 0.09, frequency, frequency, 0.11, 0.055),
      );
      break;
    default:
      tone(context, start, 330, 170, 0.07, 0.08);
  }
}
