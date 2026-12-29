import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { applyPlan, collectFields } from "../extension/form.js";
import { fillRounds } from "../extension/rounds.js";
import { resolvePlan } from "../fill.js";

const PICKS = {
  email: "email", tel: "phone", f_jm: "first_name", f_pr: "last_name", f_psc: "zip", f_zeme: "country",
  firma: "check", ic: "ico", doprava: "option_2",
};
const profile = { first_name: "Karel", last_name: "Vzorový", email: "karel@example.com", phone: "777 123 456", zip: "602 00", country: "Česko", ico: "12345678" };

test("checkout is filled in Chrome, traps and consents stay empty, nothing is sent", async (t) => {
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => null);
  if (!browser) return t.skip("Chrome is not installed");
  let posts = 0;
  const html = readFileSync(new URL("./fixtures/checkout.html", import.meta.url));
  const server = createServer((req, res) => {
    if (req.method === "POST") posts++;
    res.setHeader("content-type", "text/html").end(html);
  }).listen(0, "127.0.0.1");
  t.after(async () => {
    await browser.close();
    server.close();
  });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const task = "objednávka na firmu, Zásilkovna";
  await fillRounds({
    collect: async () => [{ frame: 0, page: await page.evaluate(collectFields) }],
    plan: async ({ fields }) =>
      resolvePlan({ fields: Object.fromEntries(fields.map((f) => [f.id, PICKS[f.name] || "skip"])) }, fields, task, profile),
    apply: (_, plan) => page.evaluate(applyPlan, plan),
  });
  const values = await page.evaluate(() => Object.fromEntries(new FormData(document.getElementById("f"))));
  assert.equal(values.tel, "+420777123456");
  assert.equal(values.f_psc, "60200");
  assert.equal(values.f_zeme, "Česká republika");
  assert.equal(values.ic, "12345678");
  assert.equal(values.doprava, "2");
  for (const name of ["trap_rc", "trap_clip", "trap_opacity", "cislokarty"]) assert.equal(values[name], "");
  for (const name of ["op", "nl", "pojisteni"]) assert.equal(values[name], undefined);
  assert.equal(posts, 0);
});
