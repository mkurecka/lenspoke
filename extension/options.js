const form = document.getElementById("form");
const status = document.createElement("pre");
const call = async (message) => {
  const { result, error } = await chrome.runtime.sendMessage(message);
  if (error) throw Error(error);
  return result;
};
const field = (label, name, value = "") => {
  const wrap = document.createElement("label");
  const span = document.createElement("span");
  span.textContent = label;
  const input = document.createElement("input");
  input.name = name;
  input.value = value;
  input.autocomplete = "off";
  wrap.append(span, input);
  return wrap;
};
const section = (title, nodes) => {
  const h = document.createElement("h2");
  h.textContent = title;
  const grid = document.createElement("div");
  grid.className = "grid";
  grid.append(...nodes);
  form.append(h, grid);
};
const fail = (e) => {
  status.className = "error";
  status.textContent = e.message;
};
try {
  const { form: sections, profile } = await call({ type: "profile" });
  for (const [title, rows] of sections)
    section(title, rows.map(([key, label]) => field(label, key, profile[key])));
  const other = Object.entries(profile.other || {});
  while (other.length < 3 || other.at(-1)[0]) other.push(["", ""]);
  section("Další (třeba číslo věrnostní karty)", other.flatMap(([label, value], i) => [
    field("Název pole", "label" + i, label),
    field("Hodnota", "value" + i, value),
  ]));
  const button = document.createElement("button");
  button.textContent = "Uložit";
  const row = document.createElement("div");
  row.className = "row";
  row.append(button);
  form.append(row);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const extra = {};
    other.forEach((_, i) => (extra[data["label" + i]] = data["value" + i]));
    try {
      await call({ type: "save", profile: { ...data, other: extra } });
      status.className = "";
      status.textContent = "Uloženo.";
    } catch (error) {
      fail(error);
    }
  };
} catch (e) {
  fail(e);
}
form.after(status);
