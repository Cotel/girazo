# Table and turn

A round is four turns. Tapping cards scores, untapping them costs more each time, and the round has a goal.

## Sub-features

- Tap a card, and see the points fly to the scoreboard.
- Activate a card that chooses others: Bow, Flame, Sprout and more.
- Untap a card for its price, or for free when a turn begins.
- Ice (`frozen`), cards that leave (`ephemeral`), and the ×2 and ×4 of Cherry.
- End the turn, undo, reload, give up, start again.

## How to get to it (user POV)

- Open the game: once the tutorial is over or skipped, this is the first screen.
- Come back later: the game goes on where it was.
- Give up: `Round and deck`, then `Give up`, twice.

## Driving it with girazo.ts

```sh
$G launch --table Cherry,Bow,Flower --turn 2-3 --views desktop,phone
$G do "shot before" "play Cherry" "play Bow > Cherry" "play Cherry" \
      "expect points=9 multiplier=4 Cherry=tapped Bow=tapped" "shot x4"
$G do "reload" "expect multiplier=4" "play Flower" "expect points=25 multiplier=1 Flower=tapped" "shot scored"
$G stop
```

It works when `x4` shows ×4 by the points, it is still there after `reload`, and `Flower` takes the score from 9 to 25: one point for each of the 4 tapped cards, itself included, times 4. For a change on the screen, add `phone-still` to the views.

- What a Lightning would give before it is used, and its count after: `$G launch --table "Lightning,Star,Eye" --turn 1-2`, then `"look Lightning" "read 3" "close" "play Star" "play Lightning"`.
- Ice and lock, in a game that still has locks: `$G launch --table "Sprout,Star:tapped,Flower:tapped,Rain:locked" --turn 3-4`, then `"play Sprout > Star#2 pay Flower" "expect Flower=frozen Star#2=up" "undo"`. The first Star of that table has a lock, so choosing it has to fail.
- The free card of a new turn: `$G launch --stage free --table Star:tapped`, then `"play Star" "expect Star=up price=1"`.
- Giving up: `"give-up" "expect stage=lost" "reload" "new-game" "expect round=1 points=0"`.
- Old games: `$G launch --old list`, and then each one.

## Gotchas

- On a phone the draw pile hangs off the right edge on purpose.
- `play` on a tapped card untaps it, and pays the price unless the card is free.
- Undo goes back within a turn only: ending the turn or changing the deck cannot be undone, and the button is off.
- After a failed `play X > Y` the game may still be choosing. `press Cancel selection` (`Cancelar selección` in Spanish) leaves it.
- The game answers a save it cannot take by starting another one, in silence. `launch` checks that it did not.
- Two cards of the same name are `Star` and `Star#2`, in the order of the table, and that order changes when a card leaves.
