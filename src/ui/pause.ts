/** The shift stands still. */
export const pause = (muted: boolean, free: boolean) => `<h1>Paused</h1>
      <div class="buttons">
        <button class="primary" data-action="resume">Resume</button>
        <button class="text" data-action="howto">How to play</button>
        ${free ? '' : '<button class="text" data-action="restart">Start again</button>'}
        <button class="text" data-action="mute">${muted ? 'Sound is off' : 'Sound is on'}</button>
        ${free ? '<button class="text" data-action="end">End the ride</button>' : '<button class="text" data-action="menu">Leave the shift</button>'}
      </div>`;
