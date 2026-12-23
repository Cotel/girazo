# Settings

Volume of music and effects, mute, and how much things move. They are saved apart from the game.

## Sub-features

- Two volumes, each with its mute button.
- Motion: as the system says, full or reduced.
- Language: there is no setting, the game follows the browser.

## How to get to it (user POV)

- `Sound and motion` in the header, at any time of a round.

## Driving it with girazo.ts

```sh
$G launch --seed 37 --views desktop,phone,desktop-en-still
$G do "open settings" "set music 40" "set effects 0" "set motion reduced" "shot settings" "close" \
      "reload" "open settings" "read 40" "shot after" "close"
$G stop
```

It works when `after` shows the same values as `settings`, and the game itself has not changed.

## Gotchas

- Nothing is heard here: only the values can be checked. Sound has its own tests in `apps/web/test`.
- `set` moves the volume 5 by 5, with the keyboard.
- Reduced motion from the system is the `-still` view; from the game, `set motion reduced`. Check both.
