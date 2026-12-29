import { chromium } from "playwright-core";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectFields, applyPlan } from "./extension/form.js";
import { fillRounds, describe } from "./extension/rounds.js";
import { planForm } from "./fill.js";
import { EXTENSION_ID, installExtension } from "./native.js";
import { askForm, connect } from "./model.js";
import { HOME, PROFILE_FORM, loadProfile } from "./profile.js";

export function showProfile() {
  const profile = loadProfile();
  console.log(join(HOME, "profile.json"));
  for (const [title, rows] of PROFILE_FORM)
    console.log(`${title}: ` + rows.map(([key, label]) => `${label} ${profile[key] ? "✓" : "–"}`).join(", "));
}

const EXTENSION = fileURLToPath(new URL("./extension", import.meta.url));

// A lasting profile of its own, so carts and logins made in this window survive.
export async function openChrome() {
  installExtension(join(HOME, "chrome/NativeMessagingHosts"), true);
  const ctx = await chromium.launchPersistentContext(join(HOME, "chrome"), {
    channel: "chrome",
    headless: process.env.LENSPOKE_HEADLESS === "1",
    viewport: null,
    // Playwright's defaults would switch extensions and the password store off.
    ignoreDefaultArgs: ["--enable-automation", "--disable-extensions", "--use-mock-keychain", "--password-store=basic"],
    args: ["--disable-blink-features=AutomationControlled", "--enable-unsafe-extension-debugging"],
  });
  const cdp = await ctx.browser().newBrowserCDPSession();
  await cdp
    .send("Extensions.loadUnpacked", { path: EXTENSION })
    .catch((e) => console.error("Tlačítko se nenačetlo: " + e.message));
  return ctx;
}

// A window for everyday use: the button is already there, details open first when none are saved.
export async function openWindow(url) {
  if (url && !/^https?:\/\//i.test(url)) throw Error("See lenspoke --help");
  const ctx = await openChrome();
  const page = ctx.pages()[0] || (await ctx.newPage());
  const { phone, street } = loadProfile();
  if (url) await page.goto(url, { waitUntil: "domcontentloaded" });
  else if (!phone || !street) await page.goto(`chrome-extension://${EXTENSION_ID}/options.html`);
  await new Promise((done) => ctx.on("close", done));
}

export async function fillInBrowser(args) {
  let shot, close = false;
  const words = [];
  for (let i = 0; i < args.length; i++)
    if (args[i] === "--shot") shot = resolve(args[++i] || "form.png");
    else if (args[i] === "--close") close = true;
    else if (args[i]) words.push(args[i]);
  const [url, ...rest] = words;
  if (!/^https?:\/\//i.test(url || "")) throw Error("See lenspoke --help");
  const task = rest.join(" ").trim();
  const profile = loadProfile();
  if (!Object.keys(profile).length && !task)
    throw Error("Profil je prázdný. Vyplň ho v rozšíření (Moje údaje) nebo v " + join(HOME, "profile.json"));
  const server = await connect();
  const ctx = await openChrome();
  let open = true;
  ctx.on("close", () => (open = false));
  try {
    const page = ctx.pages()[0] || (await ctx.newPage());
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(1500);
    const seen = new Set();
    const collect = async (target) => {
      const origin = new URL(target.url()).origin;
      const out = [];
      for (const frame of target.frames()) {
        // A foreign frame (ads, payment gate) gets no personal data.
        if (frame !== target.mainFrame() && !frame.url().startsWith(origin + "/")) continue;
        const data = await frame.evaluate(collectFields).catch(() => null);
        if (data) out.push({ frame: frame.url(), handle: frame, page: data });
      }
      return out;
    };
    const run = async (target) => {
      const handles = new Map();
      return fillRounds({
        seen,
        collect: async () => {
          const found = await collect(target);
          found.forEach((f) => handles.set(f.frame, f.handle));
          return found;
        },
        plan: (data) => planForm(askForm(server), data, task, profile),
        apply: (frame, plan) => handles.get(frame).evaluate(applyPlan, plan),
        progress: (text) => console.error(text),
      });
    };
    const report = await run(page);
    if (shot) await page.screenshot({ path: shot, fullPage: true });
    console.log(describe(report));
    if (close) return;
    console.error("Okno nechávám otevřené, zkontroluj a odešli sám. Další kroky objednávky doplním. Konec = zavři okno.");
    let last = page.url();
    while (open) {
      await new Promise((r) => setTimeout(r, 1500));
      const target = ctx.pages().at(-1);
      if (!target || target.url() === last) continue;
      last = target.url();
      if (!/^https?:/.test(last)) continue;
      await target.waitForLoadState("domcontentloaded").catch(() => {});
      await target.waitForTimeout(1000).catch(() => {});
      const next = await run(target).catch((e) => console.error(e.message));
      if (next?.filled.length) console.log(describe(next));
    }
  } finally {
    if (open) await ctx.close();
  }
}
