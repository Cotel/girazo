import { assert, describe, it } from "@effect/vitest";

import * as Piece from "../src/art/piece.ts";

const { Pieced, line, sign } = Piece;

describe("a line of a card", () => {
  it("keeps signs and lettering in the order they were written", () => {
    assert.deepStrictEqual(
      line`${sign("Turn")}, ${sign("Freeze")} ${sign("Pile")} this:`,
      [
        sign("Turn"),
        Pieced.Text({ text: "," }),
        sign("Freeze"),
        sign("Pile"),
        Pieced.Text({ text: "this:" }),
      ]
    );
  });

  it("may have no signs, or nothing at all", () => {
    assert.deepStrictEqual(line`points`, [Pieced.Text({ text: "points" })]);
    assert.deepStrictEqual(line``, []);
  });
});
