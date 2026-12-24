---
name: verify-turns
description: Checks that no turn of Girazo can go on for ever, against the real rules. Use when adding or changing a card, a price, a payment, a multiplier or a kind of move in packages/rules, or when a turn-ends test fails.
---

# Verify that every turn ends

**Promise:** whatever the cards on the table and the points, a turn runs out of moves.
**Harm if it breaks:** a player scores without end, and the best-score searches never finish.

```sh
bun run test:turns
```

About 20 seconds. `bun run check` runs it too, so every commit does.

## Why it proves more than playing turns

It does not play whole turns. It plays single moves with `Round.play` and checks the steps of an argument that holds for a turn of any length:

1. The price never falls, and paying raises it by one.
2. Between two payments, every move raises `rankOf`, which has a top at each price. Only so many moves fit. A Yoyo stands up for free, but only behind another card: it comes last in the rank, so what stood the other one up has to raise it by more. Bow does, because it leaves less weight or fewer Bows.
3. What a move scores has a maximum that does not grow with the price or the points, and the multiplier takes a few values only.
4. From price 11 on (`POINTS_ONLY`), no table has enough cards to pay with, so each payment takes the price in points.

What is scored between two payments has a fixed ceiling and the price keeps rising, so in the end the points run out.

## What it covers

| Part | Scope |
| --- | --- |
| One card | Every kind in every pose, with 0 to 8 more cards, all the mixes of upright and tilted, held or not |
| A card and its target | Every kind with `Card.hasTargets`, plain, aimed at every kind in every pose, in 7 companies |
| Any mix | 3,000 random tables with a fixed seed, up to 9 cards |

Prices 1, 2, 3, 9, 10, 11 and 1000, and random ones from 1 to 14.

In the first two parts the other cards are Stars, and the cards that act on what happens to others: alone, filling the table, and all of them in one chain. The random part checks that this is enough: it swaps the cards that take no part for Stars and asks for the same score and price. Bell, Igloo, Lantern and Yoyo always take part.

## What it leaves out

- The random part is a sample, not every table. So "the other cards only count by number and pose" is tested, not proved.
- A card with an effect at one price between 4 and 8 is only seen by the random part. Add that price to `near` in `turn-scenes.ts`.
- Only the `Current` edition. Moves of saved games under older rules are not checked.
- It says that a turn ends, not that it is short.

## When it fails

- **"The multiplier has no limit":** something doubles without a cap, as Cherry would without `HIGHEST_MULTIPLIER`.
- **"What a move scores grows with the price or with the points":** a score needs a cap, as Spiral has.
- **"the rank rises":** a move at no cost can be repeated. The message shows the table, the move and the result. If the card is right and always runs out, `weightOf` in `best-score.ts` needs its weight: an upright card must weigh more than the upright cards it can give way to. Never raise a weight without saying why the card runs out.
- **"This check does not know every kind of move":** make `movesFrom` in `best-score.ts` offer the new move, or list it as one from outside the turn.
- **"no field that these checks leave out":** vary the new field in `turn-scenes.ts` and in `TableSchema`, then add it to the list.
- **`isSameAmongStars`:** a card now looks at which cards are on the table. Stars no longer stand for the rest: add those cards to the companies.

A broken rule means the argument no longer holds, not that an endless turn exists. To find one, play from that table as `endless.test.ts` does. Report it with its moves, and do not loosen a rule to make it pass.

## Adding a card

Nothing to register: kinds come from `Card.KindSchema`. To see the check bite, remove the cap in `multiplierAfterCherry`, run it, and put the cap back.

## Coverage record

- Code: `packages/rules/src/round.ts`, `card.ts` and `move.ts`.
- Check: `turn-steps.ts` (the rules), `turn-scenes.ts` (the tables), `turn-ends.test.ts` and `turn-ends-targets.test.ts`, in `packages/rules/test`. It uses `movesFrom` and `rankOf` from `best-score.ts`.
- Last confirmed to describe the code at `e318dbc`. Move this forward only after reading the change and running the check.
