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
