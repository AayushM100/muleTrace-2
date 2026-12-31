import { test } from "node:test";
import assert from "node:assert/strict";
import { review, defaults, evaluate, snapshot } from "./review.ts";
const s = {
  rows: [
    ["1", "A", "B", 100, "10:00"],
    ["2", "B", "C", 90, "10:08"],
    ["3", "B", "D", 10, "10:09"],
  ],
  devices: { X: ["B", "C"] },
  rings: [],
  labels: { A: 0, B: 1, C: 0, D: 0 },
};
test("independent rule thresholds, labels and exact counts", () => {
  const all = review(s, defaults);
  assert.equal(all[0].score, 50);
  assert.deepEqual(review({ ...s, labels: {} }, defaults), all);
  assert.equal(evaluate(all, s.labels, 45).tp, 1);
  assert.equal(evaluate(all, s.labels, 51).fn, 1);
  assert.equal(evaluate(all, s.labels, 45, true).tp, 0);
  assert.equal(review(s, [80, 7, ...defaults.slice(2)])[0].score, 16);
});
test("recovery snapshots use chronological cutoffs", () => {
  const d = {
    proportional: {
      events: s.rows.map(([id, a, b, v, t]) => ({ a, b, v, t })),
    },
  };
  assert.equal(snapshot(d, 5, "proportional").first, 10000);
  assert.equal(snapshot(d, 9, "proportional").first, 0);
  assert.equal(snapshot(d, 9, "proportional").top, 10000);
});
