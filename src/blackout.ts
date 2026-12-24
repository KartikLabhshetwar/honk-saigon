import { vnd } from './fares';
import { mood } from './look';
import { Twist, type Stage } from './twist';

/** How much power there is so many seconds after it comes back: the lamps flicker first. */
const RETURN = [[0, 0.55], [0.09, 0], [0.55, 0.75], [0.66, 0.1], [1.25, 0.9], [1.36, 0.45], [2, 1]];
/** How strong the headlight is while it has to do without street lamps. */
const HEADLIGHT = 3.2;
/** Seconds that a line stays up. */
const STAYS = 7;

/** The city without power, until the goal is reached. */
export class Blackout extends Twist {
  /** Seconds since the power came back, or -1. */
  private back = -1;
  private rides = 0;
  private news = 0;

  enter({ bike }: Stage) {
    this.back = -1;
    mood.power.value = 0;
    bike.setHeadlight(HEADLIGHT);
    this.tell('');
  }

  start(stage: Stage) {
    this.enter(stage);
    this.rides = 0;
    this.say(`Earn ${vnd(stage.goal)} and the lights come back`, '');
  }

  leave() {
    mood.power.value = 1;
    this.tell('');
  }

  private say(text: string, tone: Twist['tone']) {
    this.tell(text, tone);
    this.news = STAYS;
  }

  update(dt: number, { fares, goal, clock, run, boost, sfx }: Stage) {
    if ((this.news -= dt) <= 0) this.tell('');
    if (this.back >= 0) return;
    if (fares.cash >= goal) {
      this.back = 0;
      boost.tank = 1;
      run.feat('lights', Math.floor(clock));
      sfx.cheer();
      return this.say('The lights are back! The whole city cheers', 'good');
    }
    if (fares.rides === this.rides) return;
    this.rides = fares.rides;
    this.say(`${vnd(goal - fares.cash)} more and the lights come back`, '');
  }

  look(dt: number, { bike }: Stage) {
    if (this.back < 0) return;
    this.back += dt;
    const next = RETURN.findIndex(([at]) => at > this.back);
    mood.power.value = next < 0 ? 1 : RETURN[Math.max(0, next - 1)][1];
    bike.setHeadlight(HEADLIGHT + (1 - HEADLIGHT) * mood.power.value);
  }
}
