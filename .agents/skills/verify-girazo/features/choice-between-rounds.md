# Choice between rounds

After a round is beaten, the player adds one of the cards offered or removes one of the deck. After the eighth, the game is won.

## Sub-features

- Add an offered card, or remove one of your own.
- Read a card before confirming.
- See the rounds and the deck.
- The end: won, lost, and a new game.

## How to get to it (user POV)

- Reach the goal and end the fourth turn.
- `Round and deck` is in the header at any time, and on this screen too.

## Driving it with girazo.ts

```sh
$G launch --offer Cherry --round 1
$G do "shot offer" "open progress" "shot deck" "close" "add Cherry" "expect round=2 deck=9 turn=1" "shot next" "reload"
$G stop
```

It works when the deck has one more card (`remove Eye` leaves one less, `deck=7`), and round 2 begins with 0 points.

- From the table itself: `$G launch --turn 4 --points 22-40 --round 1`, then `"end-turn" "expect stage=choosing dialog=choice"`.
- The end: `$G launch --stage won` and `$G launch --stage lost`, then `"shot end" "new-game"`.

## Gotchas

- `won` takes the finder about 10 seconds: it plays the eight rounds.
- Once confirmed, the choice cannot be undone.
- `add` and `remove` press the card and then the button that confirms. To stop halfway, use `press` with the name of the card.
