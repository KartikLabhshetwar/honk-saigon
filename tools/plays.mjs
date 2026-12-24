/** Prints how long people play, day by day: npm run plays, or npm run plays -- 30 for thirty days. */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const middle = (sorted) => (sorted.length ? (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2 : 0);
const minutes = (seconds) => +(seconds / 60).toFixed(1);

/** Sums up visits. Half of the riders ride longer than the middle, which one tab left open cannot move the way it moves an average. */
export function sumUp(visits) {
  const rides = visits.map((v) => v.rode).filter((s) => s > 0).sort((a, b) => a - b);
  const seen = visits.filter((v) => v.rode > 0).map((v) => v.seen).sort((a, b) => a - b);
  return {
    visits: visits.length,
    'rode a shift': rides.length,
    'riding, middle (min)': minutes(middle(rides)),
    'riding, average (min)': minutes(rides.reduce((a, b) => a + b, 0) / (rides.length || 1)),
    'on the page, middle (min)': minutes(middle(seen)),
    'shifts finished': visits.reduce((a, v) => a + v.shifts, 0),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const days = Math.max(1, Math.floor(Number(process.argv[2] ?? 14)) || 14);
  const sql = `SELECT day, seen, rode, shifts FROM visits WHERE day > date('now', '-${days} days') ORDER BY day`;
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--json', '--command', sql], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });
  const [{ results }] = JSON.parse(out.slice(out.indexOf('[')));
  const byDay = Object.groupBy(results, (v) => v.day);
  console.table({ ...Object.fromEntries(Object.entries(byDay).map(([day, visits]) => [day, sumUp(visits)])), [`last ${days} days`]: sumUp(results) });
}
