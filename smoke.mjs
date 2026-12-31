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
p.setDefaultTimeout(30000);
await p.goto(process.argv[2]);
const shot = async (n) => {
  await p.waitForTimeout(450);
  await p.screenshot({ path: ".preview" + n + ".png" });
};
async function login(page, suffix) {
  await page.locator("header .signin").click();
  const form = page.locator("dialog[open]");
  await form.locator("[name=email]").fill(process.env["TEST_EMAIL" + suffix]);
  await form
    .locator("[name=password]")
    .fill(process.env["TEST_PASSWORD" + suffix]);
  await form.locator(".primary").click();
  await page.getByLabel("Investigator profile").waitFor();
}
async function logout(page) {
  await page.getByLabel("Investigator profile").click();
  await page.getByText("Sign out", { exact: true }).click();
  await page.locator("header .signin").waitFor();
}
await shot(1);
assert.equal(
  (await p.request.get(process.argv[2] + "/api/cases")).status(),
  401,
);
if (process.env.MULETRACE_TEST_NAME) await login(p, 1);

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
if (process.env.MULETRACE_TEST_NAME) {
  const name = process.env.MULETRACE_TEST_NAME;
  await p.locator("textarea").fill("Initial evidence");
  await p.getByRole("button", { name: "Save case" }).click();
  await p.getByLabel("Case name").fill(name);
  const saved = p.waitForResponse(
    (r) => r.url().endsWith("/api/cases") && r.request().method() === "POST",
  );
  await p.getByText("Confirm save").click();
  const created = await saved;
  assert.equal(created.status(), 201);
  const casePath = process.argv[2] + "/api/cases/" + (await created.json()).id;

  await p.getByText(name + " · Revision 1", { exact: true }).waitFor();
  await p.getByLabel("Reported transfer").selectOption("MIX");
  await p.getByText(/Unsaved changes/).waitFor();
  await p.getByLabel("Attribution").selectOption("other");
  await p.locator("textarea").fill("Follow up");
  await p.getByRole("button", { name: "Save revision" }).click();
  await p.getByText("Confirm save").click();
  await p.getByText(name + " · Revision 2", { exact: true }).waitFor();
  await p.locator("nav a[href='#cases']").click();
  await p.reload();
  await p.getByLabel("Search cases").fill(name);
  await p.getByRole("button", { name: "Reports", exact: true }).click();
  await p
    .locator(".archive-report")
    .getByText(/Follow up/)
    .waitFor();
  await p.getByLabel("Report revision").selectOption("1");
  await p
    .locator(".archive-report")
    .getByText(/Initial evidence/)
    .waitFor();
  await shot(6);
  const snapshot = p.waitForEvent("download");
  await p.getByText("Download snapshot").click();
  assert.match(
    readFileSync(await (await snapshot).path(), "utf8"),
    /Initial evidence/,
  );
  await p.getByText("Open case").click();
  await p.getByText(name + " · Revision 2", { exact: true }).waitFor();
  assert.equal(await p.getByLabel("Reported transfer").inputValue(), "MIX");
  assert.equal(await p.getByLabel("Attribution").inputValue(), "other");
  await p.locator("nav a[href='#report']").click();
  assert.equal(await p.locator("textarea").inputValue(), "Follow up");
  const other = await browser.newPage();
  other.setDefaultTimeout(30000);
  await other.goto(process.argv[2] + "/#cases");
  await other.getByText("Sign in to view cases").waitFor();
  const listing = other.waitForResponse((r) => r.url().endsWith("/api/cases"));
  await login(other, 2);
  const response = await listing;
  assert.equal(response.status(), 200);
  assert.equal(
    (await response.json()).some((item) => item.name === name),
    false,
  );
  const headers = {
    authorization: await response.request().headerValue("authorization"),
  };
  for (const url of [
    casePath,
    casePath + "/reports/1",
    casePath + "/reports/2",
  ]) {
    assert.equal((await other.request.get(url, { headers })).status(), 404);
  }
  const data = { ...created.request().postDataJSON(), revision: 2 };
  assert.equal(
    (await other.request.put(casePath, { headers, data })).status(),
    404,
  );
  await logout(other);
  await other.close();
  await logout(p);
  await p.locator("nav a[href='#cases']").click();
  await p.getByText("Sign in to view cases").waitFor();
  assert.equal(await p.locator("textarea").count(), 0);
  console.log(
    "Neon login, PostgreSQL restore, two-user isolation and logout passed",
  );
}
await p.getByText("New case").click();
await p.locator('input[type="file"]').setInputFiles({
  name: "invalid.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("bad"),
});
await p.locator(".failure").waitFor();
await p.getByText("Dismiss").click();
await p.locator('input[type="file"]').setInputFiles("synthetic.json");
await p.getByText(/69,000/).waitFor();
await p.getByText("New case").click();
await p.locator('input[type="file"]').setInputFiles("demo.csv");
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
await p.locator(".menu").click();
await p.locator("nav a[href='#rings']").click();
await p.getByText("30,000", { exact: true }).waitFor();
assert.equal(await p.locator(".ringRow").count(), 24);
assert.ok(
  await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
);
await shot("ringsMobile");
await p.setViewportSize({ width: 1340, height: 890 });
await p.getByLabel("Scan source").selectOption("case");
await p.getByText("Trace R01").waitFor();
assert.equal(await p.locator(".ringRow").count(), 1);
await p.getByLabel("Scan source").selectOption("population");
await p.locator(".ringRow").last().click();
await shot("rings");
const trace = p.locator(".ringDetail button");
const tx = (await trace.innerText()).trim().split(" ")[1];
await trace.click();
await p.getByText("Network explorer").waitFor();
assert.equal(await p.locator(".options select").first().inputValue(), tx);
await browser.close();
assert.deepEqual(errors, []);
console.log("Desktop and mobile API flows passed");
