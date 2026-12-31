import { preview } from "vite";
import { chromium } from "playwright";
const server = await preview();
const browser = await chromium.launch({ channel: "msedge" });
const p = await browser.newPage({
  viewport: { width: 1340, height: 890 },
  deviceScaleFactor: 0.7,
});
p.on("pageerror", console.error);
p.setDefaultTimeout(4500);
await p.goto(server.resolvedUrls.local[0]);
const shot = async (n) => {
  await p.waitForTimeout(450);
  await p.screenshot({ path: ".preview" + n + ".png" });
};
await shot(1);
await p.locator(".launch").click();
await shot(2);
await p.getByText("Recovery", { exact: true }).click();
await p.getByText(/69,000/).waitFor();
await p.getByText("Case Report").click();
const file = p.waitForEvent("download");
await p.getByText("Export report").click();
console.log((await file).suggestedFilename());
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
await server.close();
