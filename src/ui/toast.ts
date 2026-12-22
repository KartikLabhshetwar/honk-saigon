export type ToastKind = 'success' | 'error' | 'warning' | 'info';

const PATHS: Record<ToastKind, string> = {
  success: '<path pathLength="1" d="M6 12.5l4 4 8-9"/>',
  error: '<path pathLength="1" d="M7.5 7.5l9 9"/><path pathLength="1" d="M16.5 7.5l-9 9"/>',
  warning: '<path pathLength="1" d="M12 6v7"/><circle cx="12" cy="18" r="1.6" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="6.25" r="1.6" fill="currentColor" stroke="none"/><path pathLength="1" d="M12 11v7"/>',
};

/** Status icon whose strokes draw in, ported from Rare UI's Toast (rareui.com). */
export const toastIcon = (kind: ToastKind) =>
  `<span class="ticon ${kind}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${PATHS[kind]}</svg></span>`;

/** Guess the toast tone from its text. */
export function toastKind(text: string): ToastKind {
  if (/^\+|bonus|combo|goal reached|near miss/i.test(text)) return 'success';
  if (/crash|walked off|no fare|too slow!/i.test(text)) return 'error';
  if (/slow down|rain|slick|downpour|hurry/i.test(text)) return 'warning';
  return 'info';
}
