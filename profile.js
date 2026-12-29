import { mkdirSync, readFileSync, writeFileSync, chmodSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const HOME = process.env.LENSPOKE_HOME || join(homedir(), ".lenspoke");

const ADDRESS = [["street", "Ulice a číslo"], ["city", "Město"], ["zip", "PSČ"], ["country", "Země"]];
const prefixed = (prefix) => ADDRESS.map(([key, label]) => [prefix + key, label]);

export const PROFILE_FORM = [
  ["Osobní údaje", [["first_name", "Jméno"], ["last_name", "Příjmení"], ["email", "E-mail"], ["phone", "Telefon"], ["birth_date", "Datum narození (RRRR-MM-DD)"], ...ADDRESS]],
  ["Firma", [["company_name", "Název firmy"], ["ico", "IČO"], ["dic", "DIČ"], ...prefixed("company_")]],
  ["Doručení, jen když je jiné", [["delivery_first_name", "Jméno"], ["delivery_last_name", "Příjmení"], ["delivery_phone", "Telefon"], ...prefixed("delivery_")]],
];
const KNOWN = new Set(PROFILE_FORM.flatMap(([, rows]) => rows.map(([key]) => key)));

const readJSON = (file) => {
  try {
    return JSON.parse(readFileSync(join(HOME, file), "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return {};
    throw Error(`${join(HOME, file)}: ${e.message}`);
  }
};
export const loadConfig = () => readJSON("config.json");
export const loadProfile = () => readJSON("profile.json");

export function cleanProfile(input) {
  const out = {};
  for (const key of KNOWN) {
    const value = String(input?.[key] ?? "").trim().slice(0, 200);
    if (value) out[key] = value;
  }
  const other = {};
  for (const [label, value] of Object.entries(input?.other || {}).slice(0, 20))
    if (label.trim() && String(value).trim())
      other[label.trim().slice(0, 60)] = String(value).trim().slice(0, 300);
  if (Object.keys(other).length) out.other = other;
  return out;
}

export function saveProfile(input) {
  const profile = cleanProfile(input);
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
  const file = join(HOME, "profile.json");
  writeFileSync(file + ".tmp", JSON.stringify(profile, null, 2) + "\n", { mode: 0o600 });
  chmodSync(file + ".tmp", 0o600);
  renameSync(file + ".tmp", file);
  return profile;
}
