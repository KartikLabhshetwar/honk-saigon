export const NEAR_MISS_CASH = 1000;
export const CHAIN_WINDOW = 2.2;
export const CHAIN_MAX = 5;
export const CHAIN_COMBO_AT = 3;

/** Stacks near misses landed inside a short window into a multiplied cash pot. */
export class Chain {
  step = 0;
  pot = 0;
  left = 0;

  get frac() {
    return this.left / CHAIN_WINDOW;
  }

  /** Adds near misses to the chain and reports whether it just reached the combo step. */
  hit(n: number) {
    const before = this.step;
    for (let i = 0; i < n; i++) {
      this.step = Math.min(CHAIN_MAX, this.step + 1);
      this.pot += NEAR_MISS_CASH * this.step;
    }
    this.left = CHAIN_WINDOW;
    return before < CHAIN_COMBO_AT && this.step >= CHAIN_COMBO_AT;
  }

  /** Drains the window and returns the pot once it lapses, else 0. */
  tick(dt: number) {
    if (this.left <= 0 || (this.left -= dt) > 0) return 0;
    return this.end();
  }

  /** Ends the chain and returns the pot it held. */
  end() {
    const pot = this.pot;
    this.step = this.pot = this.left = 0;
    return pot;
  }
}
