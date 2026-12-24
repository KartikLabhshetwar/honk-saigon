/** One small change to the picture. An unseen one makes shaders anew or would hold up a frame, so it waits until the picture is dark. */
export interface Step {
  (): void;
  unseen?: boolean;
}

/** Something that can wait until the game runs: it fetches what makes the picture finer and returns the steps that put it in place. */
type Job = () => Promise<Step[]>;

/** How many files come in at once. */
const LINES = 3;
/** In which order things become finer: the street first, then who rides in front of the camera, then everybody else. */
export const RANK = { street: 0, driver: 1, regulars: 2, sheets: 3, people: 4, skies: 5 };

const jobs: { rank: number; job: Job }[] = [];
let steps: Step[] = [];
let free = 0;

async function work() {
  free--;
  for (let next = jobs.shift(); next; next = jobs.shift()) steps.push(...(await next.job().catch(() => [])));
  free++;
}

/** Puts something off until the game runs, or until there is a line for it. */
export function later(rank: number, job: Job) {
  jobs.push({ rank, job });
  jobs.sort((a, b) => a.rank - b.rank);
  if (free) void work();
}

/** Starts with everything that had to wait, in order. What fails stays as simple as it is. */
export function catchUp() {
  free = LINES;
  for (let line = 0; line < LINES; line++) void work();
}

/** Puts one more thing in its place. Comes between two frames, so that none of them takes long. */
export function settle() {
  const next = steps.findIndex((step) => !step.unseen);
  if (next >= 0) steps.splice(next, 1)[0]();
}

/** Puts everything in its place at once while the picture is dark, and tells whether there was anything. */
export function settleAll() {
  const all = steps;
  steps = [];
  for (const step of all) step();
  return all.length > 0;
}
