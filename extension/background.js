import { collectFields, applyPlan } from "./form.js";
import { fillRounds, describe } from "./rounds.js";

const HOST = "cz.lenspoke.fill";

// The popup closes on any click outside it, so the work and its state live here.
const setState = (tabId, state) => chrome.storage.session.set({ ["tab" + tabId]: state });

function connectHost() {
  const port = chrome.runtime.connectNative(HOST);
  const waiting = new Map();
  let next = 1;
  port.onMessage.addListener(({ id, result, error }) => {
    const w = waiting.get(id);
    waiting.delete(id);
    if (error) w?.reject(Error(error));
    else w?.resolve(result);
  });
  port.onDisconnect.addListener(() => {
    const text = chrome.runtime.lastError?.message || "";
    for (const w of waiting.values())
      w.reject(Error("Chybí spojení s Lenspoke v tomto Macu. Spusť: lenspoke setup extension. " + text));
    waiting.clear();
  });
  return {
    call: (message) =>
      new Promise((resolve, reject) => {
        const id = next++;
        waiting.set(id, { resolve, reject });
        port.postMessage({ ...message, id });
      }),
    close: () => port.disconnect(),
  };
}

const running = new Set();
async function fill(tabId, task) {
  if (running.has(tabId)) return;
  running.add(tabId);
  const host = connectHost();
  try {
    await setState(tabId, { busy: true, text: "Čtu formulář…" });
    // Results are bound to this address: after a navigation nothing is written.
    const start = (await chrome.scripting.executeScript({ target: { tabId }, func: () => location.origin }))[0].result;
    const report = await fillRounds({
      collect: async () => {
        const found = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: collectFields });
        return found
          .filter((f) => f.result && new URL(f.result.url, start).origin === start)
          .map((f) => ({ frame: f.documentId, page: f.result }));
      },
      plan: (page) => host.call({ type: "plan", page, task }),
      apply: async (documentId, plan) =>
        (await chrome.scripting.executeScript({
          target: { tabId, documentIds: [documentId] },
          func: applyPlan,
          args: [plan],
        }))[0].result,
      progress: (text) => setState(tabId, { busy: true, text: text + " Místní model přemýšlí, první spuštění trvá déle." }),
    });
    const empty = !report.filled.length && !report.left.length && !report.manual.length;
    await setState(tabId, { text: empty ? "Na stránce nevidím žádné prázdné pole." : describe(report) });
  } catch (e) {
    await setState(tabId, { error: true, text: e.message });
  } finally {
    running.delete(tabId);
    host.close();
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message.type === "fill") {
    fill(message.tabId, message.task);
    return;
  }
  if (message.type === "profile" || message.type === "save") {
    const host = connectHost();
    host.call(message)
      .then((result) => reply({ result }), (e) => reply({ error: e.message }))
      .finally(() => host.close());
    return true;
  }
});
chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(["tab" + tabId, "task" + tabId]));
