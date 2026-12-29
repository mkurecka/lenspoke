import test from "node:test";
import assert from "node:assert/strict";
import { checkOverrides, grounded, matchOption, mergeProfile, planForm, resolvePlan } from "../fill.js";
import { cleanProfile } from "../profile.js";
import { describe } from "../extension/rounds.js";

const profile = {
  first_name: "Karel", last_name: "Vzorový", email: "karel@example.com", phone: "777 123 456",
  street: "Dlouhá 12/3", city: "Brno", zip: "602 00", country: "Česká republika", birth_date: "1985-04-07",
  company_name: "Vzor s.r.o.", company_street: "Firemní 8", company_city: "Praha", company_zip: "110 00",
};
const text = (id, label, more) => ({ id, type: "text", label, section: "", name: "", auto: "", placeholder: "", ...more });
const run = (picks, fields, task = "", p = profile, texts = []) => {
  const { plan, left } = resolvePlan({ fields: picks, texts }, fields, task, p);
  return { value: Object.fromEntries(plan.map((s) => [s.id, s.values?.[0] ?? s.option ?? s.check])), left };
};

test("values come from the profile, unknown keys are refused", () => {
  const { value, left } = run({ 1: "email", 2: "password", 3: "dic" }, [text(1, "E-mail"), text(2, "X"), text(3, "DIČ", { required: true })]);
  assert.deepEqual(value, { 1: "karel@example.com" });
  assert.match(left[1].why, /chybí DIČ/);
});
test("address splits when the form has its own house number", () => {
  const { value } = run({ 1: "street_line", 2: "house_number" }, [text(1, "Ulice"), text(2, "Č. p.")]);
  assert.deepEqual(value, { 1: "Dlouhá", 2: "12/3" });
});
test("company data and address only for a company purchase", () => {
  const fields = [text(1, "Firma"), text(2, "Město")];
  const picks = { 1: "company_name", 2: "city" };
  assert.deepEqual(run(picks, fields).value, { 2: "Brno" });
  assert.deepEqual(run(picks, fields, "objednávka na firmu").value, { 1: "Vzor s.r.o.", 2: "Praha" });
});
test("birthday never lands in another date, a lone name field gets the whole name", () => {
  const { value } = run({ 1: "birth_date", 2: "birth_date", 3: "first_name" },
    [text(1, "Datum vyzvednutí", { type: "date" }), text(2, "Datum narození", { type: "date" }), text(3, "Jméno")]);
  assert.deepEqual(value, { 2: "1985-04-07", 3: "Karel Vzorový" });
});
test("invented text is refused", () => {
  assert.equal(grounded("Jana Nováková", "pro Janu Novákovou"), true);
  assert.equal(grounded("Petr", "pro Janu Novákovou"), false);
  assert.equal(grounded("605 111 223", "telefon 605 111 222"), false);
  assert.deepEqual(checkOverrides({ first_name: "Jana", email: "x@example.com", phone: "+420605111222" }, "pro Janu, 605 111 222"),
    { first_name: "Jana", phone: "+420605111222" });
});
test("another person never inherits half of the saved one", () => {
  const merged = mergeProfile({ ...profile, delivery_street: "Jiná 1" }, { first_name: "Jana", street: "Krátká 5" });
  for (const key of ["last_name", "city", "zip", "birth_date", "delivery_street"]) assert.equal(merged[key], undefined);
  assert.equal(merged.phone, "777 123 456");
});
test("select options match by meaning", () => {
  assert.equal(matchOption("country", "Česká republika", ["Slovakia", "Czechia"]), 1);
  assert.equal(matchOption("birth_month", "04", ["Leden", "Únor", "Březen", "Duben"]), 3);
  assert.equal(matchOption("phone_prefix", "+420", ["Slovensko (+421)", "Česko (+420)"]), 1);
  assert.equal(matchOption("city", "Brno", ["Praha"]), -1);
});
test("without an instruction the model cannot tick or choose anything", async () => {
  const ask = async () => JSON.stringify({ fields: { 1: "check", 2: "option_1" } });
  const page = { title: "", fields: [text(1, "Záruka", { type: "checkbox" }), text(2, "Doprava", { type: "radio", options: ["PPL"], current: "" })] };
  assert.deepEqual((await planForm(ask, page, "", profile)).plan, []);
});
test("report and stored profile hold only what they should", () => {
  const out = describe({ filled: [{ label: "E-mail *", source: "e-mail", values: ["karel@example.com"] }], left: [], manual: [] });
  assert.doesNotMatch(out, /karel/);
  assert.deepEqual(cleanProfile({ email: " a@b.cz ", card: "4111", other: { "": "x" } }), { email: "a@b.cz" });
});
