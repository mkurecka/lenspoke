// Shared by the CLI and the extension. Filling one field can reveal others (company, delivery address).
export async function fillRounds({ collect, plan, apply, seen = new Set(), progress = () => {} }) {
  const report = { filled: [], left: [], manual: [] };
  for (let round = 0; round < 3; round++) {
    let fresh = 0;
    for (const { frame, page } of await collect()) {
      const count = {};
      const isNew = (f) => {
        const base = [frame, page.url.split(/[?#]/)[0], f.type || "manual", f.name, f.label, f.section].join("|");
        const key = base + "|" + (count[base] = (count[base] || 0) + 1);
        return !seen.has(key) && seen.add(key);
      };
      report.manual.push(...page.manual.filter(isNew));
      const fields = page.fields.filter(isNew);
      if (!fields.length) continue;
      fresh += fields.length;
      progress(`Čtu ${fields.length} polí…`);
      const answer = await plan({ ...page, fields });
      report.left.push(...answer.left);
      const done = new Map((await apply(frame, answer.plan)).map((d) => [d.id, d.ok]));
      for (const step of answer.plan)
        if (done.get(step.id)) report.filled.push({ label: step.label, source: step.source });
        else report.left.push({ label: step.label, required: step.required, why: "pole hodnotu nepřijalo" });
    }
    if (!fresh) break;
    await new Promise((r) => setTimeout(r, 900));
  }
  return report;
}

// Labels only: the caller may be a hosted assistant, so values never go into the report.
export function describe(report) {
  const tidy = (rows) =>
    rows.map((r) => ({ ...r, label: r.label.replace(/[\s:*]+$/, "") || "pole bez popisku" }));
  const [filled, left, manual] = [report.filled, report.left, report.manual].map(tidy);
  const list = (title, rows) => (rows.length ? [title, ...rows.map((r) => "  " + r), ""] : []);
  return [
    ...list(`Vyplněno (${filled.length}):`, filled.map((f) => `${f.label} ← ${f.source}`)),
    ...list("Doplň, je to povinné:", left.filter((f) => f.required).map((f) => `${f.label}: ${f.why}`)),
    ...list("Prázdné, nepovinné:", left.filter((f) => !f.required).map((f) => `${f.label}: ${f.why}`)),
    ...list("Nechávám na tobě:", manual.map((f) => `${f.label} (${f.why})`)),
    "Nic jsem neodeslal.",
  ].join("\n");
}
