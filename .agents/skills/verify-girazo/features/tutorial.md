# Tutorial

A normal game with a fixed deal, where a panel says what to try. It ends when round 1 is beaten.

## Sub-features

- The advice changes with what the player does, and nothing is forced.
- Skip it.
- Play it again from the help.

## How to get to it (user POV)

- Open the game for the first time.
- `How to play` in the header, and there the button that starts the tutorial.

## Driving it with girazo.ts

```sh
$G launch --views desktop,phone-en-still
$G do "shot start" "play Star" "shot first" "play Star#2" "play Flower" "expect points=11" "end-turn" "expect price=free"
$G state
$G do "skip-tutorial" "expect round=1 points=0 turn=1" "shot game"
$G stop
```

It works when `state` prints other advice after each play, and skipping it leaves a new game. With another order, the points are fewer than 11 and the advice suggests undoing.

From a game under way: `$G launch --seed 37`, `"open help"`, and `"press Jugar el tutorial"` (`Play the tutorial` in English). After `skip-tutorial`, the game that was waiting has to come back the same.

## Gotchas

- The tutorial is not saved: `reload` starts it again. The steps cannot compare it with the rules, so say what to expect with `expect`.
- The deal is always Star, Flower, Star; then Flame, Eye and Eye.
