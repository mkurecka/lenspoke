import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HOME } from "./profile.js";

export const HOST = "cz.lenspoke.fill";
// Derived from "key" in extension/manifest.json, so it is the same on every Mac.
export const EXTENSION_ID = "agddfmaaiincehcjhjkigkbpogphnbhm";

const quote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

// Homebrew deletes the versioned Cellar folder on upgrade, its opt link stays.
export function stableNode(path = process.execPath, exists = existsSync) {
  const linked = path.replace(/\/Cellar\/([^/]+)\/[^/]+\//, "/opt/$1/");
  return exists(linked) ? linked : path;
}

export function installExtension(
  dir = join(homedir(), "Library/Application Support/Google/Chrome/NativeMessagingHosts"),
) {
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
  const wrapper = join(HOME, "native-host.sh");
  const script = fileURLToPath(new URL("./bin/lenspoke-host.js", import.meta.url));
  // Chrome starts the host with a bare PATH, so node needs its full path.
  const env = process.env.LENSPOKE_HOME ? `LENSPOKE_HOME=${quote(HOME)} ` : "";
  writeFileSync(wrapper, `#!/bin/sh\n${env}exec ${quote(stableNode())} ${quote(script)}\n`);
  chmodSync(wrapper, 0o755);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, HOST + ".json"),
    JSON.stringify({
      name: HOST,
      description: "Lenspoke local form filling",
      path: wrapper,
      type: "stdio",
      allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
    }, null, 2),
  );
  console.log(`Hotovo. V Chrome otevři chrome://extensions, zapni „Režim pro vývojáře“, klikni na „Načíst rozbalené“ a vyber složku:
${fileURLToPath(new URL("./extension", import.meta.url))}`);
}
