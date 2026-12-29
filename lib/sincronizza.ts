import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bloccaSmartlead } from "@/lib/smartlead";

/** Manda a Smartlead le esclusioni nuove (domini e indirizzi) e annota l'esito. Va chiamata con il client amministrativo. */
export async function sincronizzaEsclusioni(sb: SupabaseClient) {
  let esito: string;
  try {
    const [{ data: voluti, error: e1 }, { data: gia, error: e2 }] = await Promise.all([
      sb.rpc("sl_esclusioni"),
      sb.from("sl_blocchi").select("valore"),
    ]);
    if (e1 || e2) throw new Error((e1 ?? e2)!.message);
    const presenti = new Set((gia ?? []).map((x) => x.valore as string));
    const nuovi = ((voluti ?? []) as { valore: string; motivo: string }[]).filter((x) => !presenti.has(x.valore));
    if (nuovi.length) {
      await bloccaSmartlead(nuovi.map((x) => x.valore));
      const { error } = await sb.from("sl_blocchi").upsert(nuovi.map((x) => ({ valore: x.valore, motivo: x.motivo })));
      if (error) throw new Error(error.message);
    }
    esito = `ok, ${nuovi.length} nuov${nuovi.length === 1 ? "a" : "e"}`;
  } catch (e) {
    esito = `errore: ${(e as Error).message.slice(0, 180)}`;
  }
  await sb.from("sl_stato").update({ ultimo_sync: new Date().toISOString(), esito_sync: esito }).eq("id", 1);
  return esito;
}
