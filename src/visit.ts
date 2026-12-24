declare global {
  interface Window {
    consent?: { question(): string };
  }
}

/** Counts how long this visit lasts and how much of it is riding. Its number is thrown away with the page, so it stands for a visit and never for a person. */
export class Visit {
  private id = crypto.randomUUID();
  private seen = 0;
  private rode = 0;
  private shifts = 0;

  tick(dt: number, riding: boolean) {
    this.seen += dt;
    if (riding) this.rode += dt;
  }

  finishShift() {
    this.shifts++;
    this.send();
  }

  /** Tells the server the sums so far. It keeps the highest ones of every visit. */
  send() {
    if (this.seen < 1 || navigator.webdriver) return;
    const sums = { id: this.id, seen: Math.round(this.seen), rode: Math.round(this.rode), shifts: this.shifts };
    navigator.sendBeacon('/api/visit', new Blob([JSON.stringify(sums)], { type: 'application/json' }));
  }
}
