import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { chiaveValida } from "@/lib/chiave";
import { sincronizzaEsclusioni } from "@/lib/sincronizza";
import { inviaMail, testoRiepilogo } from "@/lib/riepilogo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Ogni mattina (vercel.json): 1) aggiorna le esclusioni in Smartlead, 2) manda il riepilogo se c'è qualcosa.
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!chiaveValida(auth, process.env.CRON_SECRET)) return NextResponse.json({ ok: false }, { status: 401 });
  const sb = createAdminClient();
  const ora = new Date().toISOString();
  const risultato: Record<string, string> = {};

  // 1. esclusioni → Smartlead (si aggiungono solo quelle nuove)
  const esitoSync = await sincronizzaEsclusioni(sb);
  risultato.sync = esitoSync;

  // 2. riepilogo del mattino
  try {
    const { data: st } = await sb.from("sl_stato").select("ultimo_riepilogo").eq("id", 1).single();
    const dal = st?.ultimo_riepilogo ?? new Date(Date.now() - 86400000).toISOString();
    const ieri = new Date(Date.now() - 86400000).toISOString();
    const [risp, avv, inv, noInt, opp, dub] = await Promise.all([
      sb.from("sl_risposte").select("testo, contatto:sl_contatti(azienda)").eq("stato", "da_valutare").order("ricevuta_at", { ascending: false }),
      sb.from("avvisi").select("testo").eq("letto", false).gt("created_at", dal).order("created_at", { ascending: false }),
      sb.from("sl_eventi").select("id", { count: "exact", head: true }).in("tipo", ["EMAIL_SENT", "FIRST_EMAIL_SENT"]).gt("ricevuto_at", ieri),
      sb.from("sl_contatti").select("id", { count: "exact", head: true }).eq("stato", "non_interessata").gt("stato_at", ieri),
      sb.from("sl_contatti").select("id", { count: "exact", head: true }).eq("stato", "opposizione").gt("stato_at", ieri),
      sb.from("sl_contatti").select("id", { count: "exact", head: true }).eq("abbinamento", "dubbio"),
    ]);
    const risposte = ((risp.data ?? []) as unknown as { testo: string | null; contatto: { azienda: string | null } | null }[])
      .map((x) => ({ azienda: x.contatto?.azienda ?? "Azienda", testo: x.testo }));
    const avvisi = (avv.data ?? []).map((x) => x.testo as string);
    if (risposte.length || avvisi.length) {
      const a = process.env.RIEPILOGO_EMAIL;
      if (!a) throw new Error("Manca RIEPILOGO_EMAIL nelle variabili di Vercel");
      const { oggetto, html } = testoRiepilogo(
        { risposte, avvisi, ieri: { inviate: inv.count ?? 0, non_interessate: noInt.count ?? 0, opposizioni: opp.count ?? 0, dubbi: dub.count ?? 0 }, esitoSync },
        process.env.CRM_URL ?? "https://crm.welfarecare.org",
      );
      await inviaMail(a, oggetto, html);
      risultato.riepilogo = "inviato";
    } else {
      risultato.riepilogo = "niente da segnalare";
    }
    await sb.from("sl_stato").update({ ultimo_riepilogo: ora, esito_riepilogo: risultato.riepilogo }).eq("id", 1);
  } catch (e) {
    risultato.riepilogo = `errore: ${(e as Error).message.slice(0, 180)}`;
    await sb.from("sl_stato").update({ esito_riepilogo: risultato.riepilogo }).eq("id", 1);
  }
  return NextResponse.json({ ok: true, ...risultato });
}
