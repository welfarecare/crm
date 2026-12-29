import "server-only";

const BASE = "https://server.smartlead.ai/api/v1";

function chiave() {
  const k = process.env.SMARTLEAD_API_KEY;
  if (!k) throw new Error("Manca SMARTLEAD_API_KEY nelle variabili di Vercel");
  return k;
}

async function chiama(percorso: string, init?: RequestInit & { query?: Record<string, string | number> }) {
  const u = new URL(BASE + percorso);
  u.searchParams.set("api_key", chiave());
  for (const [k, v] of Object.entries(init?.query ?? {})) u.searchParams.set(k, String(v));
  const r = await fetch(u, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });
  const testo = await r.text();
  if (!r.ok) throw new Error(`Smartlead ${r.status}: ${testo.slice(0, 200)}`);
  try { return JSON.parse(testo) as unknown; } catch { return testo; }
}

/** aggiunge domini o indirizzi alla Global Block List (a blocchi da 100) */
export async function bloccaSmartlead(valori: string[]) {
  for (let i = 0; i < valori.length; i += 100) {
    await chiama("/leads/add-domain-block-list", { method: "POST", body: JSON.stringify({ domain_block_list: valori.slice(i, i + 100) }) });
  }
}
