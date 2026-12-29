import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { loadConfig } from "./profile.js";

export function localURL(value = "http://127.0.0.1:8091/v1") {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error("Expected a loopback HTTP API URL");
  return url.href.replace(/\/$/, "");
}

export async function selectModel(base, requested) {
  if (requested) return requested;
  const response = await fetch(base + "/models", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("Set LENSPOKE_MODEL or enable GET /models");
  const { data } = await response.json();
  if (data?.length !== 1 || !data[0].id)
    throw Error("Select one model with LENSPOKE_MODEL");
  return data[0].id;
}

// config.json may hold { "base_url", "model", "start": ["command", "arg"] }; start must be safe to repeat.
export async function connect() {
  const config = loadConfig();
  const endpoint = localURL(process.env.LENSPOKE_BASE_URL || config.base_url);
  if (Array.isArray(config.start) && !process.env.LENSPOKE_BASE_URL)
    await promisify(execFile)(config.start[0], config.start.slice(1), {
      timeout: 180000,
    }).catch((e) => {
      throw Error(
        e.killed
          ? "Místní model se nespustil do 3 minut (Mac asi dělá jinou náročnou práci)."
          : "Místní model se nespustil: " + (e.stderr || e.message).slice(0, 300),
      );
    });
  try {
    return { endpoint, model: await selectModel(endpoint, process.env.LENSPOKE_MODEL || config.model) };
  } catch (e) {
    if (e.message !== "fetch failed") throw e;
    throw Error(`Místní model na ${endpoint} neběží.`);
  }
}

export async function chat(endpoint, model, messages, schema, maxTokens = 1800, extra = {}) {
  const res = await fetch(endpoint + "/chat/completions", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(240000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      ...(/inkling/i.test(model)
        ? {
            reasoning_effort: "low",
            thinking_budget_tokens: 300,
            dry_multiplier: 0.8,
          }
        : {}),
      max_tokens: maxTokens,
      response_format: schema && {
        type: "json_schema",
        json_schema: { name: "step", schema },
      },
      ...extra,
    }),
  });
  if (!res.ok) throw Error((await res.text()).slice(0, 400));
  const choice = (await res.json()).choices[0];
  // Qwen4 s reasoning_effort low dává odpověď občas jen do reasoning_content
  if (!choice.message.content?.trim() && choice.finish_reason !== "length")
    choice.message.content = choice.message.reasoning_content || "";
  if (!choice.message.content?.trim() || choice.finish_reason === "length")
    throw Object.assign(Error("Model output incomplete."), {
      code: "INCOMPLETE",
    });
  return choice.message.content.trim();
}

// Matching fields needs no reasoning, and thinking tokens would multiply the wait.
export const askForm = ({ endpoint, model }) => (messages, schema, maxTokens) =>
  chat(endpoint, model, messages, schema, maxTokens, {
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
