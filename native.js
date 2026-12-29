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
  quiet = false,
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
  if (quiet) return;
  console.log(`Hotovo. V Chrome otevři chrome://extensions, zapni „Režim pro vývojáře“, klikni na „Načíst rozbalené“ a vyber složku:
${fileURLToPath(new URL("./extension", import.meta.url))}`);
}

// A double-clickable app that opens the Lenspoke window.
export function installApp(parent = join(homedir(), "Desktop")) {
  const app = join(parent, "Lenspoke.app");
  const bin = join(app, "Contents/MacOS");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(app, "Contents/Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Lenspoke</string>
<key>CFBundleIdentifier</key><string>cz.lenspoke.window</string>
<key>CFBundleExecutable</key><string>lenspoke</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
</dict></plist>
`);
  const script = fileURLToPath(new URL("./bin/lenspoke.js", import.meta.url));
  writeFileSync(join(bin, "lenspoke"), `#!/bin/sh\nexec ${quote(stableNode())} ${quote(script)} open >>"$HOME/.lenspoke/window.log" 2>&1\n`);
  chmodSync(join(bin, "lenspoke"), 0o755);
  console.log(app);
}
