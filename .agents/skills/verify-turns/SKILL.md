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

Between half a minute and two, depending on the computer. `bun run check` runs it too, so every commit does.

## Why it proves more than playing turns

It does not play whole turns. It plays single moves with `Round.play` and checks the steps of an argument that holds for a turn of any length:

1. The price never falls, and paying raises it by one.
2. Between two payments, every move raises `rankOf`, which has a top at each price. Only so many moves fit. A Yoyo stands up for free, but only behind another card: it comes last in the rank, so what stood the other one up has to raise it by more. Bow does, because it leaves less weight or fewer Bows.
3. What a move scores has a maximum that does not grow with the price, the points or the cards of the turn, and the multiplier takes a few values only. That includes what a card scores on standing up, which Cherry doubles too. An activation scores when no more cards can be chosen, all of it together: two Tops with Flame, or Key and Top, and the multiplier counts for both. The points wait in `maybeActivation`, and the move that ends the choice brings them. Lightning is the exception, and step 5 is about it.
4. From price 11 on (`POINTS_ONLY`), no table has enough cards to pay with, so each payment takes the price in points.

5. Lightning scores one more for each card already tilted this turn. There is no limit to them: Broom makes room on the table for new ones, so nine is not the most. But they are different cards, so for more of them some have to be created, and that takes the same payments as standing Lightning up again: creating a card takes a tilt of Butterfly or Spark, or a payment of Cloud, and a place, and in the long run a place takes a tilt of Broom. From price 11 on, using a Lightning or a Cherry and creating a card take a payment each. With n payments and d cards created, Lightning scores at most 4/3 × (n − d) × d, give or take what does not grow as fast: under n² / 3. The payments take n² / 2. The comment on `rules` in `turn-steps.ts` has the whole of it.

What else is scored between two payments has a fixed ceiling and the price keeps rising, so in the end the points run out.

## What it covers

| Part | Scope |
| --- | --- |
| One card | Every kind in every pose, with 0 to 8 more cards, all the mixes of upright and tilted, held or not |
| A card and its target | Every kind with `Card.hasTargets`, plain, aimed at every kind in every pose, in 7 companies |
| Any mix | 3,000 random tables with a fixed seed, up to 9 cards |

All of it twice: with the rules of new games (`Current`) and with those of the games that still have locks (`WithLocks`).

Prices 1, 2, 3, 9, 10, 11 and 1000, and random ones from 1 to 14. Cards of the turn: none, and all of those on the table with 40 more that left it; at random, any of them and up to 12 more.

In the first two parts the other cards are Stars, and the cards that act on what happens to others: alone, filling the table, and all of them in one chain. The random part checks that this is enough: it swaps the cards that take no part for Stars and asks for the same score and price. Bell, Igloo, Lantern and Yoyo always take part.

## What it leaves out

- The random part is a sample, not every table. So "the other cards only count by number and pose" is tested, not proved.
- A card with an effect at one price between 4 and 8 is only seen by the random part. Add that price to `near` in `turn-scenes.ts`.
- Editions older than `WithLocks`. No game plays new moves under them.
- `BeforeReturns`, which the games dealt before `Current` still play. What is its own, `scoreAtOnce` and `scoreOldReturn`, also runs under `WithLocks`. It passed on its own when `Current` began to score at the end. To check it again, add it to `turn-ends.test.ts` for one run.
- `BeforeTopItself`, which the games dealt before Top counted itself still play. Only Top differs, and it never scores more there than under `Current`. It passed on its own when `Current` began to count it, added to the four files for one run.
- It says that a turn ends, not that it is short.

## When it fails

- **"The multiplier has no limit":** something doubles without a cap, as Cherry would without `HIGHEST_MULTIPLIER`.
- **"What a move scores grows…":** a score needs a cap, as Spiral has. Lightning is let off one point for each card of the turn, and no more.
- **"the cards of the turn are there once each":** Lightning would count tilts, not cards. That does give endless turns, with two Bows and Flame: `endless.test.ts` plays that lap.
- **"using Lightning or Cherry and creating a card take a payment each":** a card is created, or stands up, without taking a place or a payment. Then Lightning could outgrow the price.
- **`shareOf`:** Cherry gives Lightning too much for the cards it takes. At ×8 it would already tie with what the payments take.
- **"the rank rises":** a move at no cost can be repeated. The message shows the table, the move and the result. If the card is right and always runs out, `weightOf` in `best-score.ts` needs its weight: an upright card must weigh more than the upright cards it can give way to. Never raise a weight without saying why the card runs out.
- **"This check does not know every kind of move":** make `movesFrom` in `best-score.ts` offer the new move, or list it as one from outside the turn.
- **"no field that these checks leave out":** vary the new field in `turn-scenes.ts` and in `TableSchema`, then add it to the list.
- **`isSameAmongStars`:** a card now looks at which cards are on the table. Stars no longer stand for the rest: add those cards to the companies.

A broken rule means the argument no longer holds, not that an endless turn exists. To find one, play from that table as `endless.test.ts` does. Report it with its moves, and do not loosen a rule to make it pass.

## Adding a card

Nothing to register: kinds come from `Card.KindSchema`. To see the check bite, remove the cap in `multiplierAfterCherry`, run it, and put the cap back.

## Coverage record

- Code: `packages/rules/src/round.ts`, `card.ts` and `move.ts`.
- Check: `turn-steps.ts` (the rules), `turn-scenes.ts` (the tables), `turn-promises.ts` (what is checked) and the four `turn-ends*.test.ts`, one for each edition and part so that they run at once, in `packages/rules/test`. It uses `movesFrom` and `rankOf` from `best-score.ts`.
- Last confirmed to describe the code at `89ff4b4`. Move this forward only after reading the change and running the check.
