import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";
import { review, evaluate, defaults } from "./review.ts";
const report = {
  datasets: 0,
  payments: 0,
  review: {},
  baseline: {},
  rings: {},
};
function add(target, values) {
  for (const [key, n] of Object.entries(values))
    target[key] = (target[key] ?? 0) + n;
}
for await (const line of createInterface({ input: process.stdin })) {
  const source = JSON.parse(line);
  const accounts = review(source, defaults);
  for (const simple of [false, true]) {
    const { tp, tn, fp, fn } = evaluate(
      accounts,
      source.labels,
      defaults[3],
      simple,
    );
    add(simple ? report.baseline : report.review, { tp, tn, fp, fn });
  }
  add(report.rings, source.totals);
  report.datasets++;
  report.payments += source.rows.length;
}
if (report.datasets !== 4) throw Error("Expected four synthetic datasets");
writeFileSync("benchmark.json", JSON.stringify(report, null, 2) + "\n");
