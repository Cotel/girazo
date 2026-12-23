# Feature map

What a player can do in Girazo, how to get there and how to drive it. Each file has the same four sections. Commands assume `G=.agents/skills/verify-girazo/girazo.ts` and the root of the repository.

| Feature | Where it is in the code |
| --- | --- |
| [Table and turn](table-and-turn.md) | `apps/web/src/selection.ts`, `screen/table.ts`, `screen/hands.ts`, `screen/scoreboard.ts` |
| [Card viewer](card-viewer.md) | `apps/web/src/screen/viewer.ts` |
| [The shop between rounds](choice-between-rounds.md) | `apps/web/src/screen/chooser.ts`, `screen/progress-dialog.ts` |
| [Tutorial](tutorial.md) | `apps/web/src/tutorial.ts`, `screen/coach.ts` |
| [Settings](settings.md) | `apps/web/src/settings.ts`, `settings-desk.ts`, `screen/motion.ts` |

A change is proved when every way of getting to it listed there has been driven, on desktop and on phone. If a journey fails, say so: do not soften it.
