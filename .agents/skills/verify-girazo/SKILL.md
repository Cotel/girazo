---
name: verify-girazo
description: Opens Girazo, the card game, in a real browser, sets up a legal table, plays it and leaves pictures and checked state. Use it to verify a change on the screen, reproduce a bug, take captures on desktop and phone, or see an old saved game open.
---

# Verify Girazo

One command, `girazo.ts`, opens the game, plays it with its own buttons and compares what the screen says with what the rules say. Do not write another browser script: if a step is missing, add it to `scripts/steps.ts`.

Run everything from the root of the repository, after `bun install`:

```sh
G=.agents/skills/verify-girazo/girazo.ts
$G launch --table Cherry,Bow,Flower --turn 2-3     # finds a legal game and opens it
$G do "play Cherry" "play Bow > Cherry" "play Cherry" "expect multiplier=4" "shot x4"
$G stop
```

Shells that forget their variables between calls need the full path, or `G=…` in each one. This folder is the one linked from `.claude/skills`.

`$G help` lists every option and step. Cards answer to their name in English, in Spanish or in the code: `Bow`, `Arco` and `Arch` are the same one.

## Launch

`$G launch` returns when the game can be played: cards on the table, letters drawn, animations over, and the screen agreeing with the rules. It takes 15 to 20 seconds. It prints the state and the name of the session; the other commands use the only session running, or `--session NAME`.

What to open, with `--target`:

| Target | What it is | When |
| --- | --- | --- |
| `single` (default) | a fresh build of this checkout, in one HTML file, served on a free port | almost always |
| `file` | the same file, opened from disk as someone who downloads it | only to check that. `reload` fails there now and then: Chromium shows the storage of a file empty until the next reload, with any page |
| `dev` | its own development server, on a free port | while editing: it reloads by itself. Only one per checkout |
| `web` | the published site | after publishing. Its rules may not be those of this checkout |

With `web`, the games you play are not sent to the history of the site. `--send-games` lets them through, only for the check right after publishing: use one view, and note the `sentGame` that `log.jsonl` gives, to discard that game later. `--at URL` opens a local copy of the site instead (`docs/PUBLICAR.md` says how to serve one).

How to see it, with `--views` (default `desktop,phone`): `desktop` is 1280 × 800 with a mouse, `phone` is 390 × 844 with touch, and `small` is 320 × 568, also with touch, for the narrowest screens. Add `-en` for English (Spanish if not) and `-still` for reduced motion: `--views phone-en-still,desktop`. Every step runs in all the views, each with its own saved game. `--only VIEW` limits a command to one.

What to start from:

- **A table**, as above: `--table "Star:frozen,Moon" --round 3 --points 10-14 --price 2`. Poses are `up` (if none is given), `tapped`, `frozen`, `locked`, `ephemeral` and `any`. Asking for `locked` plays with the rules of the games that had locks; `--locks` does too, without asking for one. Also `--turn`, `--multiplier`, `--cards`, `--deck Cherry,Cloud`, `--offer Cherry` (in the shop between rounds), `--money 28-40` (to spend there) and `--stage free|shopping|won|lost`. It plays legal games by the rules until one gets there, usually in under 5 seconds (10 with `--money`), and the same request always gives the same game. Other cards may be on the table too. If it finds none, ask for less.
- **A saved game**: `--save FILE`. `$G find` with the same options writes one without opening a browser, and every session leaves its own in `start.json`.
- **A game saved under older rules**: `--old NAME` (`--old list` shows them). It fails if the points or the table are no longer those written down when it was played.
- **A new game**: `--seed 37`.
- **Nothing**: a first visit, which opens the tutorial.

Never write to `localStorage` or call the game's code to get somewhere: a state nobody can reach proves nothing.

The browser is the Chromium that Playwright leaves in its cache, or the Chrome of the computer. Nothing is added to the project. If the computer needs something of its own, it goes outside the repository, in `~/.config/verify-girazo.json`, and never here:

```json
{ "browser": "/path/to/chrome", "env": { "LD_LIBRARY_PATH": "…", "FONTCONFIG_FILE": "…" } }
```

## Doctor

`$G doctor` changes nothing. Run it first when anything looks odd. It fails if the browser or the server are gone, if the game has changed since it was built, if letters are not drawn, if the screen and the rules disagree, if the page scrolls sideways or if there are errors in the console.

`$G state` prints what is on the screen: round, points, price, cards with their pose, what the game is saying, and every button by its accessible name.

## Drive

`$G do "STEP" "STEP"...` stops at the first step that fails, with exit code 1 and a picture named `failed-…`. After each step it waits for the animations and checks points, goal, turn, price, multiplier and every card against the rules. A play the game does not take is a failure.

- `play Star`, `play Star#2` for the second Star of the table, `play Bow > Cherry` to choose Cherry, `play Sprout > Star pay Flower` to say also which card pays.
- `film bells Bow > Star` plays like `play` and saves ten pictures on the way (`bells-00` to `bells-09`), to see what happens on the way. `film bonuses end-turn` does it with the end of the turn.
- `tilt Sprout` only taps it, without its choice. `look Star` opens its large copy, and `close` closes that or any panel.
- `end-turn`, `undo` (in the shop it puts the removed card back), `reload` (fails unless the saved game, the scoreboard and every card are the same afterwards), `give-up`, `new-game`.
- In the shop between rounds: `renew` pays for three other cards, `remove Eye` pays to take one out and stays there, and `add Cherry` takes it and starts the next round. `pick Cherry` only marks it. `look Cherry` keeps the mouse over it, or the finger down on the phone, until `close`.
- `open help`, `open progress` (rounds and deck) and `open settings`; there, `set music 40`, `set effects 0` and `set motion reduced`. `skip-tutorial`, on a first visit.
- `expect points=20 multiplier=4 Cherry=tapped Star#2=frozen Eye=gone`. The facts are `points`, `goal`, `turn`, `price` (`free` when it is), `multiplier` (1 when the screen shows none), `round`, `stage`, `money` (to spend in the shop, `none` outside), `dialog` (`none`), and how many `cards` on the table, in the `deck` and left in the `pile`. The poses are `up`, `tapped`, `frozen`, `locked`, `ephemeral`, `free` (no ice or lock) and `gone`. `read TEXT` looks for what the screen says.
- `press NAME` for any other button, by its accessible name **in the language of the view** (`$G state` prints them; use `--only VIEW` if there are two languages), and `key NAME` for the keyboard.

With two views, count 3 to 10 seconds per step, and about 10 for `reload`: give a long `do` two minutes, or split it.

Presses are real mouse and touch events on the button: one that is covered or off the screen fails, as it would for a person.

[features/README.md](features/README.md) says how to reach and drive each part of the game.

## Evidence

Everything stays in `.verify/SESSION/`, which git ignores: the pictures in `shots/`, each step with its result in `log.jsonl`, the game it started from in `start.json`, and what the build and the browser said in `processes.log`. `order.json` and `session.json` are its own notes. Nobody deletes these folders: do it with your own when the proof has been handed over.

- `shot NAME` saves `NAME-VIEW.png` for each view, once the figures have landed. **Open the pictures and look at them**: the checks read numbers and names, not whether something is ugly or out of place.
- Show the action and its result: a picture before, the step, and a picture after.
- For a change on the screen, take desktop and phone, and one of them with `-still`.
- `reload` belongs in any proof about what is saved.

## Cleanup

`$G stop` ends the browser and the server of that session, by process number, and deletes only its build and its browser profile. The evidence stays. Always run it, also after a failure. A session nobody uses for 30 minutes stops by itself.

At most two sessions at once, and `launch` refuses a third and names the two: without a graphics card each one takes several cores while it plays, and almost nothing between commands.

## Helpers

- `girazo.ts`: the commands. The only file to run.
- `scripts/find.ts` looks for tables, `scripts/rules.ts` reads the screen and the rules, `scripts/page.ts` presses and waits, `scripts/steps.ts` has the steps, `scripts/keeper.ts` keeps the browser alive between commands, `scripts/session.ts` and `scripts/cdp.ts` are the plumbing.
- `old-saves.json`: games saved under older rules, with the points and table they had then.

`bun run typecheck` covers them, so a change in the game that breaks the skill shows up there.

It does not cover sound (only its settings), other browsers than Chromium, how smooth the motion is (it draws a few frames a second to spare the processor), a screen reader itself, or whether something looks good.
