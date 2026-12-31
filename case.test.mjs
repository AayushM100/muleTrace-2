import { test } from "node:test";
import assert from "node:assert/strict";
import { replay } from "./case.mjs";
const result = {
  scores: [{ id: "A", score: 35, band: "Review" }],
  disputed: {
    ranking: ["A"],
    events: [
      { a: "V", b: "A", v: 0.3 },
      { a: "A", b: "B", v: 0.1 },
      { a: "B", b: "A", v: 0.1 },
      { a: "A", b: "ATM", v: 0.2 },
    ],
  },
};
test("replay uses attributed amounts, integer paise and API evidence", () => {
  const frame = replay(result);
  assert.equal(frame.ranked[0].left, 0.1);
  assert.equal(frame.ranked[0].score, 35);
  assert.equal(frame.accounts.get("ATM").left, 0.2);
  assert.equal(frame.accounts.get("V").left, 0);
});
test("each replay step conserves the complaint through a return and cash exit", () => {
  for (let n = 1; n <= 4; n++) {
    const frame = replay(result, "disputed", n);
    assert.equal(frame.events.length, n);
    assert.equal(
      Array.from(frame.accounts.values()).reduce(
        (sum, a) => sum + Math.round(a.left * 100),
        0,
      ),
      30,
    );
    assert.equal(frame.accounts.has("ATM"), n === 4);
  }
});
