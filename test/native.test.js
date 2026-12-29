import test from "node:test";
import assert from "node:assert/strict";
import { stableNode } from "../native.js";

test("extension host survives a Homebrew node upgrade", () => {
  const cellar = "/opt/homebrew/Cellar/node/23.7.0/bin/node";
  assert.equal(stableNode(cellar, () => true), "/opt/homebrew/opt/node/bin/node");
  assert.equal(stableNode("/usr/local/Cellar/node@22/22.1.0/bin/node", () => true), "/usr/local/opt/node@22/bin/node");
  assert.equal(stableNode(cellar, () => false), cellar);
  assert.equal(stableNode("/usr/bin/node", () => true), "/usr/bin/node");
});
