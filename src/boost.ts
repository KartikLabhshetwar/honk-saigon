/** How much of the tank each bold thing fills. */
const GAINS = { near: 0.2, perfect: 0.2, jump: 0.25, drop: 0.3, rival: 0.25, fan: 0.08, envelope: 0.04 };
/** How many seconds a full tank lasts. */
const BURST = 2.8;

/** Bold riding fills the tank, and a full tank is good for one burst of speed. */
export class Boost {
  /** From 0, empty, to 1, full. */
  tank = 1;
  on = false;

  get ready() {
    return !this.on && this.tank >= 1;
  }

  reset() {
    this.tank = 1;
    this.on = false;
  }

  add(what: keyof typeof GAINS, times = 1) {
    this.tank = Math.min(1, this.tank + GAINS[what] * times);
  }

  /** Lights a full tank and tells whether there was one. */
  start() {
    if (!this.ready) return false;
    this.on = true;
    return true;
  }

  update(dt: number) {
    if (!this.on) return;
    this.tank = Math.max(0, this.tank - dt / BURST);
    this.on = this.tank > 0;
  }
}
