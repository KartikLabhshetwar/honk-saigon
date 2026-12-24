import type { User } from '../net';
import { avatar, back, esc, sheet } from './parts';

/** What the game knows about the signed-in player, and the ways out. */
export const account = (user: User) =>
  sheet(
    'Your account',
    `<div class="idcard">${avatar(user)}<p><b>${esc(user.name)}</b><span>@${esc(user.handle)}</span></p></div>
      <p>Your X name, handle and picture appear next to the scores you save. The game cannot post for you or read your messages.</p>`,
    `<button class="text" data-action="signout">Sign out</button><button class="text" data-action="forget">Delete my scores and sign out</button>${back}`,
  );
