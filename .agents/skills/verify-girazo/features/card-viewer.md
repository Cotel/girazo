# Card viewer

The large copy of a card: its drawing, what it does in words, and its options.

## Sub-features

- Look at a card without playing it.
- Read what it does, and why it cannot be used now.
- Pick one of its options, or only tap it.
- Close it.

## How to get to it (user POV)

- Desktop: pass the mouse over a card, or reach it with the keyboard. Click a card with two modes (Flame, Sprout, Cloud) to keep it open.
- Phone: tap a card. While choosing cards for another one, a long press.

## Driving it with girazo.ts

```sh
$G launch --table Sprout,Star:tapped,Flower:tapped --views desktop,phone,phone-en
$G do "look Star" "read 3" "shot star" "close" "look Sprout" "shot sprout" "close" "tilt Sprout"
$G stop
```

It works when `look` prints the text of the card in each language, the points do not change until `tilt`, and the copy does not cover the card it is about.

By keyboard, on desktop: the first three `"key Tab"` go through the header and the fourth reaches the first card, which opens its copy. Then `"shot focus"`, and `"key Enter"` to play it.

## Gotchas

- On a phone the large copy stays until it is closed, and covers other cards: `close` before the next step.
- On desktop only Flame, Sprout and Cloud open their copy. Any other card is played at once or, if it chooses another one, goes straight to choosing on the table. There, `Just tap` (`Solo girar`) is over the right end of the panel, and `tilt` presses it.
- The buttons of the copy ignore presses for a third of a second after it opens. The steps wait for it.
- `look` does not do the long press of the phone.
