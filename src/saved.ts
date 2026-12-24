/** Keeps a value on this device; where the browser allows no storage the game goes on without it. */
export function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

export function recall(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function forget(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    return;
  }
}
