import { mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function install(target = "all", home = homedir()) {
  const source = fileURLToPath(new URL("./skills/lenspoke", import.meta.url));
  const paths = { codex: ".agents", claude: ".claude" };
  if (!["all", ...Object.keys(paths)].includes(target))
    throw Error("Choose codex, claude or all");
  for (const [client, dir] of Object.entries(paths)) {
    if (target !== "all" && target !== client) continue;
    const parent = join(home, dir, "skills");
    mkdirSync(parent, { recursive: true });
    const dest = join(parent, "lenspoke");
    try {
      symlinkSync(source, dest, "dir");
    } catch (e) {
      if (e.code !== "EEXIST" || realpathSync(dest) !== realpathSync(source))
        throw e;
    }
    console.error(client + " skill ready");
  }
}
