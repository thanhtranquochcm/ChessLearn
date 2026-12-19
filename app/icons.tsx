const paths = {
  Learn: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  Puzzles:
    "M4 4h6a2.55 2.55 0 1 1 4 0h6v6a2.55 2.55 0 1 0 0 4v6h-6a2.55 2.55 0 1 0-4 0H4v-6a2.55 2.55 0 1 1 0-4Z",
  Play: "M5 4Q5 2 7 3l14 8q2 1 0 2L7 21q-2 1-2-1Z",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  close: "M6 6l12 12M6 18 18 6",
  down: "m6 9 6 6 6-6",
  left: "m15 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1",
  flip: "M3 8h17l-4-4M21 16H4l4 4",
  sound: "M11 5 6 9H3v6h3l5 4ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
  muted: "M11 5 6 9H3v6h3l5 4ZM16 9l5 5M21 9l-5 5",
  check: "m5 12 5 5L20 7",
  board: "M3 3h18v18H3ZM9 3v18M15 3v18M3 9h18M3 15h18",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Knight() {
  return (
    <svg
      viewBox="0 0 40 42"
      width="37"
      height="40"
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M6 39v-4h29v4zM9 32c1-9 12-10 12-18-3 5-7 4-11 9l-6-3 2-6 9-9V1l7 3c10 1 15 14 11 28Z" />
      <path
        d="M22 7q10 6 8 21"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="14.5" cy="11.4" r="1.5" fill="white" />
    </svg>
  );
}
