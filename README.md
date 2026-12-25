# Girazo

**[Play it in your browser](https://girazo.cotel.workers.dev)**

A card game for one player. Tap your cards to score, untap them to use them again, and beat eight rounds.

[![The last turn of a round: Cherry doubles Flower, and 31 points become 47](docs/girazo.gif)](docs/girazo.mp4)

[Watch 20 seconds with music](docs/girazo.mp4)

## How to play

- A round lasts 4 turns. The first asks for 22 points and each one after that asks for 4 more. Fall short and the game is over.
- Tap an untapped card to use it. Once tapped, it stays that way.
- From the second turn on, a new card arrives and you untap one for free.
- Some cards untap others, for a price: 1 the first time in a turn, 2 the second, 3 the third. Each card says what you pay with, such as points, other cards or freezing them. Bow does it for free.
- Between rounds there is a shop. The points you scored above the goal are your money: pay to see three other cards or to remove one from your deck, then take one card for free. Removing costs 8, and 8 more for each card you have removed in the whole game.

![Between rounds: take Mouth, Cherry or Rain, or pay to see three other cards or to remove one](docs/between-rounds.jpg)

The order matters: Flower scores a point per tapped card, plus 2 if every card is tapped, so it is worth more at the end of a turn. The game has a playable tutorial, and [every card is explained here](docs/CARTAS.md), in Spanish.

## Run it

You need [Bun](https://bun.sh) 1.4.5 and Node.js 24.

```sh
bun install
bun run dev
```

[Alchemy](https://alchemy.run) serves the game at http://localhost:1337, with the API and a database of its own. No account needed.

`bun run build:single` writes the whole game to `apps/web/dist-single/index.html`, a single file that opens without a server or a connection.

## How it is built

| Where | What |
| --- | --- |
| `packages/rules` | The rules, as pure functions. The linter stops them from importing any screen, browser or Node code. |
| `apps/web` | The game on screen. [Effect](https://effect.website) runs state, moves and saving; [PixiJS](https://pixijs.com) draws the table and [GSAP](https://gsap.com) moves it. |
| `packages/history` | What a recorded game is, without names, to study the balance of the cards. Pure too. |
| `apps/api` | Receives the recorded games and keeps them in a Cloudflare D1 database. |
| `alchemy.run.ts` | Puts the site and the API together in one Cloudflare Worker and publishes it with Alchemy. |

A game stores `{ seed, moves, rewardCount }` and a separate flag for giving up. Games saved without `rewardCount` keep the original 12 rewards. New games draw from 30: every card but Eye and Star. They also carry `removalPricing`, because removing a card used to cost 20 every time and the games dealt then keep that price, and `starterCount`, the size of the first deck: games without it started with 8 cards and keep the Cherry of then. `topCounts` says that Top counts itself: games without it keep the Top that only counted the others. All the luck is cast from the seed at the start, and the table is what you get by replaying the moves. Saving, reloading and undoing all work that way.

PixiJS only draws. Every card has a transparent HTML button on top, so mouse, touch, keyboard and screen readers share one way in.

Sound effects are synthesised in the browser, and so is the music: it is a score written as code, not an audio file.

The design documents (`reglas-*.md`) and the notes for coding agents (`AGENTS.md`) are in Spanish.

## Checks

```sh
bun run check
```

Types, lint, formatting and tests, plus a test that writes deliberate mistakes and makes sure the linter rejects them. It runs on every commit.

The rules are also checked against two simulators written separately, in Python and C++, whose results are saved in the repository. `bun run test:python` compares the best possible score of 426 deals. `bun run test:simulator` compares 1,249 random turns with the first 20 cards, under the rules they had, and 1,075 with the 28 there were before Bell, Lantern, Yo-yo and Igloo. Run `bun run test:simulator:heavy` separately for the two largest turns (zero-based indices 945 and 527). These searches can take hours and use several GB of memory.

## License

Girazo is [MIT](LICENSE), including its art, music and text.

Work by other people is not covered by that license: it keeps its own license or, in one case, has none. [PROVENANCE.md](PROVENANCE.md) lists it. The lettering is [Permanent Marker](https://fonts.google.com/specimen/Permanent+Marker) (Apache 2.0) and [Rubik](https://fonts.google.com/specimen/Rubik) (SIL OFL 1.1).
