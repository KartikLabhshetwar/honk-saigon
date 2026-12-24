/** Whether the game runs on a phone or a tablet, which gets by with simpler shapes and smaller pictures. */
export const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
/** Whether pictures are worth loading in full. */
export const sharp = !coarse;
