# Honk Saigon: a motorbike taxi game

Honk Saigon is a free 3D browser game about driving a motorbike taxi, called a "xe om" in Vietnam, through rush-hour Saigon. Pick up customers waving from the sidewalk, weave through swarms of scooters and cyclos, and drop them off before their patience runs out. Clear five shifts across a day and night in the city and earn as much Vietnamese dong (VND) as you can. Each shift lasts under three minutes. There is nothing to download and no account needed: the game runs in any modern browser with WebGPU or WebGL 2, on desktop or phone.

Play it at <https://honksaigon.fun/>.

## How do you play Honk Saigon?

- Stop inside the orange ring to pick up a customer, then follow the green arrow, mini-map and beacon to the drop-off.
- The meter grows with distance. Arrive early for a bigger tip and 5 to 15 extra seconds on the clock. Crashes cut the tip and break your combo.
- Pass close to traffic at speed for Near Miss cash. Near misses within about 2 seconds chain up to x5, and a crash loses the pot.
- Honk so nearby scooters move aside.
- Reach the earnings goal to clear a level. 1.5x the goal earns 2 stars and 2x earns 3 stars.

## What levels and modes are there?

Five levels, each with its own time limit, earnings goal, traffic, weather and music. Each level also has three challenges.

| Level | Time limit | Earnings goal | Street event |
| --- | --- | --- | --- |
| Morning Commute | 105 seconds | 75,000 VND | None |
| Lunch Rush | 130 seconds | 145,000 VND | None |
| Monsoon Hour | 130 seconds | 140,000 VND | Flooded street |
| Neon Night | 155 seconds | 210,000 VND | Police checkpoint |
| Festival Eve | 155 seconds | 255,000 VND | Lion dance |

![Honk Saigon gameplay on Festival Eve: a motorbike taxi takes Aunty Lan past two dancing lions and their flag bearers under strings of red lanterns](https://honksaigon.fun/screenshots/festival-eve.jpg)

Night Shift is an endless mode that unlocks after Festival Eve: traffic and impatience keep rising, and you play to beat your best. Daily Shift is one seeded shift per day, the same for every player. Only your first run counts, and a Share button copies your result and streak.

## What are the controls?

Keyboard: W or Up to throttle, A and D or Left and Right to steer, S or Down to brake and reverse, H to honk, Esc or P to pause, M to mute. On phones and tablets, touch controls appear automatically, in landscape or portrait.

## Who are the passengers?

Six regular customers, each with a face, a personality and their own lines: Aunty Lan the street-food vendor, Minh the late student, Mr. Hoang the office manager, Grandma Tu, Priya the backpacker from Pune and Chef Bao with a pot of pho. Each regular has a 5-chapter story in your contacts book, told one chapter per ride. Some rides come with a twist: Rush (half the time, double tip), Fragile (a crash ruins the tip) or Two stops.

## What is the garage?

Every shift's earnings go into savings. In the garage you spend them on a louder horn, rain tires, a comfy seat, a tuned engine and paint colours.

## Guides and stories

- [Why you should play Honk Saigon](https://honksaigon.fun/blog/why-play-honk-saigon/): nine reasons it is worth a coffee break.
- [How to play Honk Saigon](https://honksaigon.fun/blog/how-to-play-honk-saigon/): a beginner's guide to your first shift.
- [How to get 3 stars on every level](https://honksaigon.fun/blog/honk-saigon-three-star-guide/): tips, combos, riders and garage upgrades.
- [What is a xe om?](https://honksaigon.fun/blog/what-is-a-xe-om/) Saigon's motorbike taxis, explained.

## Frequently asked questions

### Is Honk Saigon free?

Yes. Honk Saigon is free to play in the browser, with no download, sign-up or account. The source code is open under the Apache-2.0 license.

### What do I need to play?

A modern browser with JavaScript and WebGPU or WebGL 2. The game uses WebGPU when the browser supports it and falls back to WebGL 2 automatically.

### Does Honk Saigon work on phones?

Yes. Touch controls with icons and labels appear automatically on touch screens, and the game plays in landscape or portrait.

### What is a xe om?

A xe om is a motorbike taxi in Vietnam: the passenger rides on the back seat behind the driver. The name means "hug bike". In Honk Saigon you are the xe om driver.

### Is my progress saved?

Yes. Unlocked levels, stars, best scores, garage savings and your Daily Shift streak are saved in your browser's local storage.

### Who made Honk Saigon?

Honk Saigon was made by [Kartik Labhshetwar](https://x.com/code_kartik). The source code is on [GitHub](https://github.com/KartikLabhshetwar/honk-saigon) under the Apache-2.0 license. The music is by Komiku and the sounds are from Freesound, all CC0.

Last updated 23 December 2026. A Markdown version of this page is at [/index.md](https://honksaigon.fun/index.md) and a site summary for AI agents is at [/llms.txt](https://honksaigon.fun/llms.txt).
