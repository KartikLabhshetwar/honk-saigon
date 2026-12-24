import type { User } from '../net';
import { avatar, esc, page } from './parts';

/** What the game knows about the signed-in player, and the ways out. Deleting is asked twice. */
export const account = (user: User, sure: boolean) =>
  page(
    'Your account',
    'Signed in with X',
    `<section>
      ${avatar(user)}
      <h2>${esc(user.name)}</h2>
      <p class="blurb">@${esc(user.handle)}</p>
      ${
        sure
          ? `<p>This takes your name and your scores off every leaderboard. It cannot be undone. What you have opened on this device stays.</p>
      <div class="buttons"><button class="primary" data-action="account">Keep them</button><button class="text" data-action="erase">Delete my scores and sign out</button></div>`
          : `<p>Your X name, handle and picture appear next to the scores you save. The game cannot post for you or read your messages.</p>
      <div class="buttons"><button class="text" data-action="signout">Sign out</button><button class="text" data-action="forget">Delete my scores</button></div>`
      }
    </section>`,
  );
