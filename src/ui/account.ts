import type { User } from '../net';
import { ICON, avatar, esc, page } from './parts';

/** What the game knows about the signed-in player, and the ways out. Deleting is asked twice. */
export function account({ handle, name, avatar: picture }: User, sure: boolean, signIn: boolean) {
  const about = handle
    ? 'Your X name, handle and picture appear next to the scores you save. The game cannot post for you or read your messages.'
    : `This name appears next to the scores you save. There is no password: this browser remembers you.${signIn ? ' Connect X to ride as the same driver on every device. Your scores come along.' : ''}`;
  const ways = handle ? '<button class="text" data-action="signout">Sign out</button>' : signIn ? `<button class="text" data-action="connect">${ICON.x}Connect X</button>` : '';
  return page(
    'Your account',
    handle ? 'Signed in with X' : 'Your name on the leaderboard',
    `<section>
      ${avatar({ handle, name, avatar: picture })}
      <h2><bdi>${esc(name)}</bdi></h2>
      ${handle ? `<p class="blurb">@${esc(handle)}</p>` : ''}
      ${
        sure
          ? `<p>This takes your name and your scores off every leaderboard. It cannot be undone. What you have opened on this device stays.</p>
      <div class="buttons"><button class="primary" data-action="account">Keep them</button><button class="text" data-action="erase">Delete my scores and sign out</button></div>`
          : `<p>${about}</p>
      <div class="buttons">${ways}<button class="text" data-action="forget">Delete my scores</button></div>`
      }
    </section>`,
  );
}

/** Asks the player to connect X before the first ride of a visit, with a way to ride without it. */
export const invite = (ride: string) =>
  page(
    'Before you ride',
    'Save your scores on the leaderboard',
    `<section>
      <h2>Ride as yourself</h2>
      <p>Connect X and your best shifts go on the leaderboard with your X name and picture. The game cannot post for you or read your messages.</p>
      <div class="buttons"><button class="primary" data-action="connect">${ICON.x}Connect X</button><button class="text" data-action="${ride}">Play without X</button></div>
    </section>`,
  );
