# The shop between rounds

After a round is beaten, the points above its goal are money. The player can pay to see three other cards (8, then 16, then 24...) and to remove one card of the deck (once per shop: 8, and 8 more for each one removed in the whole game). Taking one of the three cards is free and starts the next round. So does going on without one, with the button that confirms while no card is marked. After the eighth, the game is won.

Games dealt while removing cost 20 every time keep that price: `$G launch --old fixed-price`. Those dealt before the passive cards have to take a card. Those dealt before the shop use the same screen without money: they add a card or remove one, for free.

## Sub-features

- See three other cards, and remove one of your own.
- What cannot be paid is dimmed and says how much is missing.
- Read any card, offered or from the deck, in its large copy.
- Put back a card just removed.
- See the rounds and the deck.
- The end: won, lost, and a new game.

## How to get to it (user POV)

- Reach the goal and end the fourth turn.
- Large copy: with the mouse over a card, with the keyboard on it, or holding a finger down.
- `Round and deck` is in the header at any time, and on this screen too.

## Driving it with girazo.ts

```sh
$G launch --stage shopping --money 28-40
$G do "shot offer" "pick Eye" "shot picked" "remove Eye" "expect stage=shopping" "undo" "remove Eye" "reload"
$G do "renew" "reload" "shot renewed" "state"
$G stop
```

It works when `money` goes down by the price each time, the deck loses the card, `undo` gives both back, and `reload` finds the same three cards. Then `add` one of the three that `state` prints: the next round begins with 0 points and one more card in the deck.

- Going on without a card: `"skip-card" "expect stage=playing points=0"`. To leave a card already marked, press it again: `"pick Eye" "pick Eye"`.
- Paying twice by mistake: the button for three other cards also stays off for a second each time the shop changes, so `renew` waits for it. `"twice 480 Ver otras tres cartas por 8 puntos"` pays once.
- Leaving by mistake: the button that goes on without a card stays off for a second each time it appears, because it takes the place of the one that removes. `"pick Eye" "twice 480 Quitar Ojo" "expect stage=shopping"`, and with the keyboard `"remove Eye" "press Devolverla" "key Enter 120" "expect stage=shopping"`. `"key Escape 120" "expect dialog=choice"` checks that Escape does not close the shop.
- The large copy: `"look Eye" "shot large" "close"`. It must not cover the money nor the button that confirms.
- With nothing to spend: `$G launch --stage shopping --money 0-7`, then `"pick Eye" "shot short"`. The button says what is missing.
- From the table itself: `$G launch --turn 4 --points 22-40 --round 1`, then `"end-turn" "expect stage=shopping dialog=choice"`.
- The longest deck: `$G launch --stage shopping --round 7`. The whole deck has to fit without scrolling.
- A game dealt before the shop: open one of `$G launch --old list` and play it until the round ends, or `--save` one with `rewardCount` 23.
- The end: `$G launch --stage won` and `$G launch --stage lost`, then `"shot end" "new-game"`.

## Gotchas

- `won` takes the finder about 10 seconds: it plays the eight rounds.
- More than 30 of money is rare: the finder may give up. Ask for less, or for a later round.
- Seeing three other cards, taking one and going on without one cannot be undone. A removal can, only right after it.
- `add` and `remove` press the card and then the button that confirms. To stop halfway, use `pick`.
