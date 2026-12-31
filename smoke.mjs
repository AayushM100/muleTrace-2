import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
const errors = [];
const browser = await chromium.launch({ channel: "msedge" });
const p = await browser.newPage({
  viewport: { width: 1340, height: 890 },
  deviceScaleFactor: 0.7,
});
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(4500);
await p.goto(process.argv[2]);
const shot = async (n) => {
  await p.waitForTimeout(450);
  await p.screenshot({ path: ".preview" + n + ".png" });
};
await shot(1);
await p.locator(".launch").click();
await p.getByText("Account X", { exact: true }).waitFor();
await shot(2);
await p.locator("nav a[href='#signals']").click();
await p.getByText(/14 detected/).waitFor();
await p.getByLabel("Find account").fill("SHOP");
await p.getByText("Low · 20/100").waitFor();
await p.getByLabel("Find account").fill("POOL");
await p.getByText(/Time-ordered return/).waitFor();
await shot(4);
await p.getByLabel("Reported transfer").selectOption("R01");
await p.locator("nav a[href='#network']").click();
await p.getByText("Account HUB", { exact: true }).waitFor();
await shot(5);
await p.getByLabel("Reported transfer").selectOption("MIX");
await p.getByText("Account MIXED", { exact: true }).waitFor();
assert.equal(await p.locator(".amount h2").textContent(), "₹2,000");
await p.getByLabel("Attribution").selectOption("other");
assert.equal(await p.locator(".amount h2").textContent(), "₹8,000");
await p.getByLabel("Reported transfer").selectOption("TX001");
await p.getByText("Account X", { exact: true }).waitFor();
await p.getByText("Recovery", { exact: true }).click();
await p.getByText(/69,000/).waitFor();
await p.getByText("Case Report").click();
const file = p.waitForEvent("download");
await p.getByText("Export report").click();
const report = readFileSync(await (await file).path(), "utf8");
assert.match(report, /69,000/);
assert.match(report, /Shared device/);
await p.getByText("New case").click();
await p
  .locator("input")
  .setInputFiles({
    name: "invalid.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("bad"),
  });
await p.locator(".failure").waitFor();
await p.getByText("Dismiss").click();
await p.locator("input").setInputFiles("synthetic.json");
await p.getByText(/69,000/).waitFor();
await p.getByText("New case").click();
await p.locator("input").setInputFiles("demo.csv");
await p
  .getByText(/80,000/)
  .first()
  .waitFor();
await p.getByText("Money Trail", { exact: true }).click();
await p.getByTitle("Play", { exact: true }).click();
await p.getByText("2 / 9").waitFor();
await p.locator(".brand").click();
await p.setViewportSize({ width: 390, height: 844 });
await shot(3);
await p.locator(".launch").click();
await p.locator(".menu").click();
await p.locator("nav a").first().click();
await p.getByText(/69,000/).waitFor();
await browser.close();
assert.deepEqual(errors, []);
console.log("Desktop and mobile API flows passed");
