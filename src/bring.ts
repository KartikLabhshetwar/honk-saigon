/** About how many bytes the start needs, for as long as not every file has told its size. */
const LOAD = 4.2e6;
const TRIES = 3;
const GZIP = 0x1f;
const load = { due: 0, got: 0 };
let tell: (share: number) => void = () => {};

/** Tells again and again how much of what the start needs has arrived, from 0 to 1. */
export const watch = (told: typeof tell) => void (tell = told);

async function read(path: string, waits: boolean) {
  const reply = await fetch(import.meta.env.BASE_URL + path, waits ? { priority: 'low' } : undefined);
  if (!reply.ok) throw new Error(String(reply.status));
  if (waits || !reply.body) return reply.blob();
  load.due += Number(reply.headers.get('Content-Length'));
  const reader = reply.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    load.got += part.value.length;
    tell(Math.min(1, load.got / Math.max(load.due, LOAD)));
  }
  return new Blob(parts);
}

/** Fetches a file, again when the line breaks. One that waits leaves the line to the others and does not count for the start. */
export async function bring(path: string, waits = false): Promise<Blob> {
  for (let left = TRIES; ; ) {
    try {
      return await read(path, waits);
    } catch {
      if (!--left) throw new Error(`${path} did not load`);
      await new Promise((r) => setTimeout(r, 600 * (TRIES - left)));
    }
  }
}

/** Opens a file that is squeezed with gzip, unless the server has done so already. */
export async function open(file: Blob) {
  const data = await file.arrayBuffer();
  if (new Uint8Array(data, 0, 1)[0] !== GZIP) return data;
  if ('DecompressionStream' in window) return new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('three/addons/libs/fflate.module.js');
  return gunzipSync(new Uint8Array(data)).buffer as ArrayBuffer;
}
