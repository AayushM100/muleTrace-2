import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
const errors = [];
const browser = await chromium.launch({ channel: "msedge" });
const p = await browser.newPage({
  viewport: { width: 1340, height: 890 },
  deviceScaleFactor: 0.7,
});
p.on("pageerror", (e) => {
  console.error(e.message);
  errors.push(e.message);
});
p.setDefaultTimeout(30000);
await p.goto(process.argv[2]);
const shot = async (n) => {
  await p.waitForTimeout(450);
  await p.screenshot({ path: ".preview" + n + ".png" });
};
async function login(page, suffix) {
  const form = page.locator(".accessCard form");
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
  await page.locator(".tryDemo").waitFor();
}
async function fitGraph() {
  const svg = p.locator(".graph .scroll > svg");
  await svg.waitFor();
  const positions = () =>
    svg
      .locator(".node")
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("transform")));
  const before = await positions();
  await p.getByRole("button", { name: "Fit to Screen" }).click();
  assert.deepEqual(await positions(), before);
  const fitted = await svg.boundingBox();
  assert.ok(
    fitted.y >= -1 && fitted.y + fitted.height <= p.viewportSize().height + 1,
  );
  const bounds = await svg.evaluate((el) => {
    const panel = el.parentElement.getBoundingClientRect();
    const rects = Array.from(el.querySelectorAll(".node, path, text"), (n) =>
      n.getBoundingClientRect(),
    );
    return [
      Math.min(...rects.map((r) => r.left)) - panel.left,
      panel.right - Math.max(...rects.map((r) => r.right)),
      Math.min(...rects.map((r) => r.top)) - panel.top,
      panel.bottom - Math.max(...rects.map((r) => r.bottom)),
    ];
  });
  assert.ok(
    bounds.every((n) => n >= 0),
    "Clipped content: " + bounds,
  );
  assert.ok(
    Math.abs(bounds[0] - bounds[1]) < 3 && Math.abs(bounds[2] - bounds[3]) < 3,
    "Off-center graph: " + bounds,
  );
}
async function navigateGraph(name) {
  const svg = p.locator(".graph .scroll > svg");
  const original = await svg.getAttribute("viewBox");
  const enter = p.getByRole("button", { name: "Enter fullscreen" });
  await enter.click();
  await p.locator(".graphShell.expanded").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".graphShell").clientHeight >= innerHeight - 2,
  );
  if (name !== "rings") await p.locator(".expanded .timeline").waitFor();
  await shot("full-" + name);
  const node = svg.locator(".node").nth(1);
  const before = await node.getAttribute("transform");
  const box = await svg.boundingBox();
  const x = box.x + box.width * 0.31,
    y = box.y + box.height * 0.08;
  const world = () =>
    svg.evaluate(
      (el, [x, y]) => {
        const point = new DOMPoint(x, y).matrixTransform(
          el.getScreenCTM().inverse(),
        );
        return [point.x, point.y];
      },
      [x, y],
    );
  const anchor = await world();
  await p.mouse.move(x, y);
  await p.mouse.wheel(0, -100);
  await p.waitForFunction(
    (start) =>
      document.querySelector(".scroll > svg").getAttribute("viewBox") !== start,
    original,
  );
  const zoomed = await world();
  assert.ok(Math.hypot(anchor[0] - zoomed[0], anchor[1] - zoomed[1]) < 1);
  const start = await node.boundingBox();
  await p.mouse.down();
  await p.mouse.move(x + 48, y + 36, { steps: 6 });
  await p.mouse.up();
  const end = await node.boundingBox();
  assert.ok(
    Math.abs(end.x - start.x - 48) < 2 && Math.abs(end.y - start.y - 36) < 2,
  );
  assert.equal(await node.getAttribute("transform"), before);
  await fitGraph();
  await p.getByTitle("Reset zoom", { exact: true }).click();
  assert.equal(await svg.getAttribute("viewBox"), original);
  await p.getByRole("button", { name: "Exit fullscreen" }).click();
  await enter.waitFor();
  await p.waitForFunction(() => !document.fullscreenElement);
  await svg.scrollIntoViewIfNeeded();
  const panel = await p.locator(".graph .scroll").boundingBox();
  const pageY = await p.evaluate(() => scrollY);
  await p.mouse.move(panel.x + panel.width * 0.2, panel.y + panel.height * 0.1);
  await p.mouse.wheel(0, 100);
  await p.waitForFunction(
    (width) =>
      document.querySelector(".scroll > svg").viewBox.baseVal.width > width,
    Number(original.split(" ")[2]),
  );
  assert.equal(await p.evaluate(() => scrollY), pageY);
  await p.getByTitle("Reset zoom", { exact: true }).click();
  assert.equal(await svg.getAttribute("viewBox"), original);
}
async function dragAccount() {
  const node = p.locator(".node").nth(1);
  const target = node.locator("rect").first();
  await target.scrollIntoViewIfNeeded();
  const origin = await node.getAttribute("transform");
  const edge = p.locator(".scroll svg path").first();
  const path = await edge.getAttribute("d");
  const box = await target.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 38, y - 27, { steps: 8 });
  await p.mouse.up();
  assert.notEqual(await node.getAttribute("transform"), origin);
  assert.notEqual(await edge.getAttribute("d"), path);
  await target.click();
  assert.equal(await node.getAttribute("aria-pressed"), "true");
  assert.equal(
    await node.evaluate((el) => getComputedStyle(el).outlineStyle),
    "none",
  );
  await fitGraph();
  await p.getByTitle("Reset zoom", { exact: true }).click();
  await p.getByTitle("Reset account positions").click();
  assert.equal(await node.getAttribute("transform"), origin);
  await p.getByTitle("Zoom in", { exact: true }).click();
  await target.scrollIntoViewIfNeeded();
  const start = await target.boundingBox();
  await p.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await p.mouse.down();
  await p.mouse.move(1, 1, { steps: 8 });
  await p.mouse.up();
  const moved = await node.boundingBox(),
    region = await p.locator(".graph .scroll").boundingBox();
  assert.ok(
    moved.x >= region.x &&
      moved.y >= region.y &&
      moved.x + moved.width <= region.x + region.width + 1 &&
      moved.y + moved.height <= region.y + region.height + 1,
  );
  await p.getByTitle("Reset account positions").click();
  await p.getByTitle("Reset zoom", { exact: true }).click();
}
await p.locator(".tryDemo").waitFor();
await shot(1);
await p.setViewportSize({ width: 390, height: 844 });
await shot("gateMobile");
assert.ok(
  await p
    .locator(".accessCard small")
    .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
);
await p.setViewportSize({ width: 1340, height: 890 });
await p.getByRole("button", { name: "Create account" }).click();
await p.locator("[name=name]").waitFor();
await p.getByText("Back to sign in").click();
await p.goto(process.argv[2] + "/#rings");
await p.reload();
await p.locator(".tryDemo").waitFor();
assert.equal(await p.locator("nav, .graph, .ringRow").count(), 0);
await p.locator(".tryDemo").click();
await p.getByText("Ring discovery", { exact: true }).waitFor();
await p.reload();
await p.getByText("Ring discovery", { exact: true }).waitFor();
await p.getByRole("button", { name: "Exit demo" }).click();
await p.locator(".tryDemo").waitFor();
assert.equal(await p.locator("nav").count(), 0);

assert.equal(
  (await p.request.get(process.argv[2] + "/api/cases")).status(),
  401,
);
if (process.env.MULETRACE_TEST_NAME) await login(p, 1);
else await p.locator(".tryDemo").click();
await p.getByText("Account X", { exact: true }).waitFor();
await shot(2);
await navigateGraph("network");
await dragAccount();
await p.getByLabel("Reported transfer").click();
await shot("picker");
await p.keyboard.press("Escape");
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
await fitGraph();
await shot("fitTall");
await p.getByTitle("Reset zoom", { exact: true }).click();
await dragAccount();
await p.getByLabel("Reported transfer").selectOption("MIX");
await p.getByText("Account MIXED", { exact: true }).waitFor();
assert.equal(await p.locator(".amount h2").textContent(), "₹2,000");
await p.getByLabel("Attribution").selectOption("other");
assert.equal(await p.locator(".amount h2").textContent(), "₹8,000");
await p.getByLabel("Reported transfer").selectOption("TX001");
await p.getByText("Account X", { exact: true }).waitFor();
await p.getByText("Recovery", { exact: true }).click();
await p
  .locator(".columns > section:not(.timing)")
  .getByText(/69,000/)
  .first()
  .waitFor();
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
  await p.locator("nav a[href='#alerts']").click();
  await p.locator('a[href="#team"]').click();
  await p.getByPlaceholder("Team name").fill(name);
  await p.getByRole("button", { name: "Create team", exact: true }).click();
  await p.getByPlaceholder("Member investigator ID").waitFor();
  await p.locator('a[href="#board"]').click();
  await p.getByText("Create case from trail").click();
  await p.getByText("Trail MIX · Open").waitFor();
  await p.getByPlaceholder("Investigation note").fill("Team evidence");
  await p.getByText("Add note").click();
  await p.getByText("Evidence and notes (1)").waitFor();
  await p.getByText("Escalate", { exact: true }).click();
  await p.getByText("Trail MIX · Escalated").waitFor();
  await p.getByLabel("Workspace", { exact: true }).selectOption("demo");
  await p.getByLabel("Demo role").waitFor();
  await p.locator("nav a[href='#report']").click();
  const other = await browser.newPage();
  other.setDefaultTimeout(30000);
  await other.goto(process.argv[2] + "/#cases");
  await other.locator(".tryDemo").waitFor();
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
  assert.equal(await p.locator("nav").count(), 0);
  await p.locator(".tryDemo").click();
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
await dragAccount();
await navigateGraph("trail");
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
await fitGraph();
await shot("fitMobile");
await p.setViewportSize({ width: 1340, height: 890 });
await p.getByLabel("Scan source").selectOption("case");
await p.getByText("Trace R01").waitFor();
assert.equal(await p.locator(".ringRow").count(), 1);
await p.getByLabel("Scan source").selectOption("population");
await p.locator(".ringRow").last().click();
await p.locator(".ringPreview svg[viewBox]").last().waitFor();
await dragAccount();
await shot("rings");
await navigateGraph("rings");
const trace = p.locator(".ringDetail button.primary");
const tx = (await trace.innerText()).trim().split(" ")[1];
await trace.click();
await p.getByText("Network explorer").waitFor();
assert.equal(await p.locator(".options select").first().inputValue(), tx);
await p.locator("nav a[href='#alerts']").click();
await p
  .getByText("Needs action", { exact: true })
  .and(p.locator("button"))
  .waitFor();
await shot("alerts");
await p.getByRole("button", { name: "Needs action" }).click();
await p.getByRole("button", { name: /Create case · Demo/ }).click();
await p.getByText("Escalate", { exact: true }).click();
await p.getByText(/· Escalated/).waitFor();
await p.getByLabel("Demo role").selectOption("Viewer");
assert.equal(await p.getByText("Close case", { exact: true }).count(), 0);
await p.getByLabel("Demo role").selectOption("Supervisor");
await p.locator('a[href="#rules"]').click();
await p.getByLabel("Alert threshold").fill("60");
await p.getByText("Apply and rescore").click();
await p.locator('a[href="#accuracy"]').click();
await p.getByText(/Review rules · ≥ 60/).waitFor();
await p.locator('a[href="#data"]').click();
await p.getByText(/accepted payments/).waitFor();
await p.getByLabel("Import review files").setInputFiles([
  {
    name: "payments.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "sender,receiver,amount,time\nA,B,1234,10:00\nB,C,1234,10:05",
    ),
  },
  {
    name: "accounts.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("account_id,label\nA,0\nB,1\nC,0"),
  },
]);
await p.getByText(/2 accepted payments/).waitFor();
await p.getByText(/3 labels/).waitFor();
await p.getByLabel("Review dataset").selectOption("current");
await p.locator('a[href="#team"]').click();
await p.getByText("Board permissions").waitFor();
await p.locator("nav a[href='#trail']").click();
await p.getByText("Show table").click();
await p.getByLabel("Time from reported transfer").selectOption("5");
await p.setViewportSize({ width: 390, height: 844 });
await p.locator(".menu").click();
await p.locator("nav a[href='#alerts']").click();
await p.getByPlaceholder("Search account").waitFor();
await shot("alertsMobile");
assert.ok(
  await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
);
await browser.close();
assert.deepEqual(errors, []);
console.log("Desktop and mobile API flows passed");
