const $ = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const tabId = Number(new URLSearchParams(location.search).get("tab")) || tab.id;
const key = "tab" + tabId;

const show = (state) => {
  $("go").disabled = Boolean(state?.busy);
  $("out").textContent = state?.text || "";
  $("out").className = state?.error ? "error" : "";
};
const stored = await chrome.storage.session.get([key, "task" + tabId]);
show(stored[key]);
// The next checkout step continues with the same instruction.
$("task").value = stored["task" + tabId] || "";
chrome.storage.session.onChanged.addListener((changes) => changes[key] && show(changes[key].newValue));

$("go").onclick = () => {
  show({ busy: true, text: "Čtu formulář…" });
  const task = $("task").value.trim();
  chrome.storage.session.set({ ["task" + tabId]: task });
  chrome.runtime.sendMessage({ type: "fill", tabId, task });
};
$("task").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("go").click();
  }
};
$("task").focus();
