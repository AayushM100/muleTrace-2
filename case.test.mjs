import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { trace, parse } from "./case.mjs";
const csv = readFileSync("demo.csv", "utf8");
const rows = parse(csv);
test("reproduces the 26-minute complaint", () => {
  const result = trace(rows);
  assert.equal(result.left, 80000);
  assert.deepEqual(
    result.ranked.slice(0, 3).map((a) => [a.id, a.left]),
    [
      ["X", 33000],
      ["D", 26000],
      ["E", 10000],
    ],
  );
  assert.equal(result.accounts.get("ATM").left, 20000);
  assert.equal(result.accounts.get("X").reasons.length, 2);
});
test("conserves the complaint amount throughout playback", () => {
  for (let n = 1; n <= rows.length; n++) {
    const r = trace(rows.slice(0, n));
    assert.equal(r.left + (r.accounts.get("ATM")?.left || 0), 100000);
  }
});
test("ignores unrelated deposits and caps attribution", () => {
  const r = trace([
    ...rows,
    { id: "10", a: "Q", b: "E", v: 90000, t: "10:30" },
    { id: "11", a: "E", b: "ATM", v: 50000, t: "10:31" },
  ]);
  assert.equal(r.left, 70000);
  assert.equal(r.events.at(-1).v, 10000);
  assert.equal(r.accounts.has("Q"), false);
});
test("rejects invalid CSV input", () => {
  for (const bad of ["TX002", "10:03", "40000", ",A,B,", "Sender"].map(
    (key, i) => csv.replace(key, ["TX001", "26:12", "-1", ",,B,", "Wrong"][i]),
  ))
    assert.throws(() => parse(bad));
});
