// Tempo's practice bands use the source puzzle rating at import time.
export const levels = [
  { name: "Warm-ups", min: 0, range: "Unrated" },
  { name: "Beginner", min: 1, range: "Under 900" },
  { name: "Easy", min: 900, range: "900–1199" },
  { name: "Intermediate", min: 1200, range: "1200–1599" },
  { name: "Advanced", min: 1600, range: "1600–1999" },
  { name: "Expert", min: 2000, range: "2000+" },
] as const;

export function levelOf(rating: number) {
  return levels.filter((level) => rating >= level.min).length - 1;
}

export const themeNames = {
  mate: "Checkmate",
  deflection: "Deflection",
  discoveredAttack: "Discovered attack",
  fork: "Fork",
  hangingPiece: "Hanging piece",
  pin: "Pin",
  promotion: "Promotion",
  skewer: "Skewer",
};
export type Theme = keyof typeof themeNames;

export function puzzleUrl(id: string, theme?: Theme) {
  return "?puzzle=" + id + (theme ? "&theme=" + theme : "");
}
