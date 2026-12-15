import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localURL, selectModel } from "../model.js";
import { install } from "../agents.js";
import { validateStep, urlAllowed, searchURL, resultHref } from "../core.js";

test("inference stays on loopback", () => {
  assert.equal(
    localURL("http://localhost:1234/v1/"),
    "http://localhost:1234/v1",
  );
  for (const host of [
    "https://example.org",
    "http://localhost.example.org",
    "http://localhost@example.org",
  ])
    assert.throws(() => localURL(host));
});
test("explicit model bypasses discovery", async () => {
  assert.equal(await selectModel("invalid", "local-model"), "local-model");
});
test("only observed public links can be opened", () => {
  const snap = { links: [{ href: "https://example.org" }] };
  assert.equal(validateStep({ action: "open", id: 1 }, snap).ok, true);
  assert.equal(validateStep({ action: "open", id: 2 }, snap).ok, false);
  assert.equal(
    validateStep({ action: "navigate", url: "https://example.org" }, snap).ok,
    false,
  );
  assert.equal(urlAllowed("http://127.0.0.1").ok, false);
});
test("skill installation is repeatable and preserves existing directories", (t) => {
  const home = mkdtempSync(join(tmpdir(), "lenspoke-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  install("all", home);
  install("all", home);
  for (const dir of [".agents", ".claude"])
    assert.equal(
      realpathSync(join(home, dir, "skills/lenspoke")),
      realpathSync("skills/lenspoke"),
    );
  const other = join(home, "other");
  mkdirSync(join(other, ".agents/skills/lenspoke"), { recursive: true });
  assert.throws(() => install("codex", other));
});
test("type needs an observed field and text", () => {
  const snap = { inputs: [{ label: "hledání: Hledat" }] };
  assert.deepEqual(validateStep({ action: "type", id: 1, text: " Duna " }, snap), {
    ok: true, action: "type", id: 1, text: "Duna", label: "hledání: Hledat",
  });
  assert.equal(validateStep({ action: "type", id: 2, text: "x" }, snap).ok, false);
  assert.equal(validateStep({ action: "type", id: 1 }, snap).ok, false);
});
test("search builds a public results URL and unwraps result links", () => {
  const step = validateStep({ action: "search", text: "Duna cena" }, {});
  assert.equal(step.ok, true);
  assert.match(step.url, /^https:\/\/html\.duckduckgo\.com\/html\/\?q=Duna%20cena/);
  assert.equal(searchURL("a b", "https://example.org/s?q={q}"), "https://example.org/s?q=a%20b");
  assert.equal(validateStep({ action: "search", text: "" }, {}).ok, false);
  assert.equal(
    resultHref("https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fx&rut=1"),
    "https://example.org/x",
  );
});
