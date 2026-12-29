// Both functions run inside the page (page.evaluate / chrome.scripting), so each must be self-contained.

export function collectFields() {
  const clean = (s, n = 90) =>
    String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  const nodes = [];
  const walk = (root) => {
    for (const el of root.querySelectorAll("*")) {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) nodes.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.right + scrollX > 0 && r.bottom + scrollY > 0;
  };
  // Shops hide trap fields for robots (Shoptet: a clipped, inert "Surname"). Filling one marks the order as spam.
  const tucked = (el) => {
    for (let n = el; n; n = n.parentElement || n.getRootNode().host) {
      if (n.inert || n.getAttribute("aria-hidden") === "true") return true;
      const r = n.getBoundingClientRect();
      if ((r.width <= 1 || r.height <= 1) && getComputedStyle(n).overflow !== "visible") return true;
    }
    return false;
  };
  const visible = (el) =>
    box(el) &&
    !tucked(el) &&
    (!el.checkVisibility ||
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  const labelOf = (el) => {
    const root = el.getRootNode();
    const by = (el.getAttribute("aria-labelledby") || "")
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => root.getElementById?.(id)?.innerText || "")
      .join(" ");
    const own = [...(el.labels || [])]
      .map((l) => {
        if (!l.querySelector("select,textarea")) return l.innerText;
        const copy = l.cloneNode(true);
        copy.querySelectorAll("select,textarea,script,style").forEach((n) => n.remove());
        return copy.textContent;
      })
      .join(" ");
    let near = "";
    if (!clean(by) && !clean(own) && !el.getAttribute("aria-label")) {
      let n = el;
      for (let up = 0; up < 3 && n && !clean(near); up++) {
        for (let p = n.previousElementSibling; p && !clean(near); p = p.previousElementSibling)
          if (!p.matches("input,select,textarea") && !p.querySelector("input,select,textarea"))
            near = p.innerText;
        n = n.parentElement;
        if (n?.querySelectorAll("input:not([type=hidden]),select,textarea").length > 1) break;
      }
    }
    return clean(by) || clean(own) || clean(el.getAttribute("aria-label")) ||
      clean(near) || clean(el.placeholder) || clean(el.title) || clean(el.name || el.id);
  };
  const heads = [...document.querySelectorAll("h1,h2,h3,h4,h5,legend")].filter(box);
  const sectionOf = (el) => {
    const legend = el.closest("fieldset")?.querySelector("legend");
    if (legend && clean(legend.innerText)) return clean(legend.innerText, 60);
    let last = "";
    for (const h of heads) {
      if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) last = h.innerText;
      else break;
    }
    return clean(last, 60);
  };
  const SECRET =
    /passw|heslo|\bcvv|\bcvc|card.?(num|no\b|code|exp)|č[ií]slo karty|platnost karty|one-time|\botp\b|captcha|\bpin\b/i;
  const CONSENT =
    /souhlas|podm[ií]nk|gdpr|osobn[ií]ch [uú]daj|newsletter|novink|obchodn[ií] sd[eě]len|agree|consent|terms|privacy|subscribe|marketing/i;
  const fields = [], manual = [], groups = new Map();
  let next = 1;
  for (const el of nodes) {
    el.removeAttribute("data-lp-fill");
    const type = el.tagName === "INPUT" ? el.type : el.tagName.toLowerCase();
    if (/^(hidden|submit|button|reset|image|color|range)$/.test(type)) continue;
    if (el.disabled || el.readOnly) continue;
    const toggle = type === "radio" || type === "checkbox";
    // Styled radios and checkboxes hide the input itself; their label is what the person sees.
    if (!visible(el) && !(toggle && [...(el.labels || [])].some(visible))) continue;
    const label = labelOf(el);
    const hint = `${label} ${el.name} ${el.id} ${el.autocomplete || ""}`;
    if (type === "search" || /^(q|query|search)$/i.test(el.name)) continue;
    const required = el.required || el.getAttribute("aria-required") === "true" || /\*\s*$/.test(label);
    if (type === "password" || type === "file" || SECRET.test(hint) || /^cc-/.test(el.autocomplete || "")) {
      manual.push({ label, why: type === "file" ? "soubor" : "citlivý údaj" });
      continue;
    }
    if (type === "checkbox") {
      if (el.checked) continue;
      if (CONSENT.test(hint)) {
        manual.push({ label, why: "souhlas" });
        continue;
      }
    }
    if (type === "radio") {
      const key = (el.form ? [...document.forms].indexOf(el.form) : "") + "|" + (el.name || next);
      let g = groups.get(key);
      if (!g) {
        g = { id: next++, type, label: sectionOf(el) || clean(el.name), section: "", name: clean(el.name, 40), required, options: [], current: "" };
        groups.set(key, g);
        fields.push(g);
      }
      g.options.push(label);
      if (el.checked) g.current = label;
      el.setAttribute("data-lp-fill", `${g.id}:${g.options.length - 1}`);
      continue;
    }
    if (type !== "checkbox" && type !== "select" && el.value.trim()) continue;
    if (type === "select" && el.multiple) continue;
    const id = next++;
    el.setAttribute("data-lp-fill", String(id));
    const f = { id, type, label, section: sectionOf(el), name: clean(el.name || el.id, 40), auto: clean(el.autocomplete, 40), placeholder: clean(el.placeholder, 40), required };
    if (el.maxLength > 0) f.maxLength = el.maxLength;
    if (type === "select") {
      f.options = [...el.options].slice(0, 300).map((o) => clean(o.text, 60));
      f.current = clean(el.selectedOptions[0]?.text, 60);
      f.empty = !el.value;
    }
    fields.push(f);
  }
  return { url: location.href, title: clean(document.title), fields, manual };
}

export async function applyPlan(plan) {
  const find = (id) => {
    const search = (root) => {
      const hit = root.querySelector(`[data-lp-fill="${id}"]`);
      if (hit) return hit;
      for (const el of root.querySelectorAll("*"))
        if (el.shadowRoot) {
          const deep = search(el.shadowRoot);
          if (deep) return deep;
        }
      return null;
    };
    return search(document);
  };
  const fire = (el, ...names) =>
    names.forEach((n) => el.dispatchEvent(new Event(n, { bubbles: true, composed: true })));
  const mark = (el, color) => {
    el.style.outline = `2px solid ${color}`;
    el.style.outlineOffset = "1px";
  };
  // React and Vue watch the native setter, a plain el.value = … would be reverted.
  const write = (el, value) =>
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, value);
  const done = [];
  for (const step of plan) {
    const el = find(step.option != null && step.radio ? `${step.id}:${step.option}` : step.id);
    let ok = false;
    if (el && step.radio) {
      if (!el.checked) el.click();
      ok = el.checked;
      mark(el.labels?.[0] || el, "#16a34a");
    } else if (el && step.check) {
      if (!el.checked) el.click();
      ok = el.checked;
      mark(el.labels?.[0] || el, "#16a34a");
    } else if (el && step.option != null) {
      el.selectedIndex = step.option;
      fire(el, "input", "change", "blur");
      ok = el.selectedIndex === step.option;
      mark(el, ok ? "#16a34a" : "#f59e0b");
    } else if (el && step.values && !el.value.trim()) {
      el.focus();
      for (const value of step.values) {
        if (el.maxLength > 0 && value.length > el.maxLength) continue;
        write(el, value);
        if (el.value && !el.validity.patternMismatch && !el.validity.typeMismatch) {
          ok = true;
          break;
        }
      }
      if (!ok) write(el, "");
      fire(el, "input", "change");
      el.blur();
      await new Promise((r) => setTimeout(r, 60));
      ok = ok && Boolean(el.value);
      mark(el, ok ? "#16a34a" : "#f59e0b");
    }
    done.push({ id: step.id, ok });
  }
  return done;
}
