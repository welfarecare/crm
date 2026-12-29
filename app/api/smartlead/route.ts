import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { chiaveValida, statoChiave } from "@/lib/chiave";

export const dynamic = "force-dynamic";
const MAX = 256 * 1024;

// Riceve gli eventi di Smartlead (invio, risposta, categoria, disiscrizione, rimbalzo).
// Indirizzo da configurare in Smartlead: https://crm.welfarecare.org/api/smartlead?k=<SMARTLEAD_WEBHOOK_SECRET>
export async function POST(req: NextRequest) {
  if (!chiaveValida(req.nextUrl.searchParams.get("k"), process.env.SMARTLEAD_WEBHOOK_SECRET)) {
    const k = req.nextUrl.searchParams.get("k");
    console.warn("smartlead 401", { chiaveRicevuta: k ? `${k.length} caratteri` : "assente", impostazione: statoChiave(process.env.SMARTLEAD_WEBHOOK_SECRET) });
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const testo = await req.text();
  if (testo.length > MAX) return NextResponse.json({ ok: false, errore: "troppo grande" }, { status: 413 });
  let corpo: unknown;
  try { corpo = JSON.parse(testo); } catch { return NextResponse.json({ ok: false, errore: "json non valido" }, { status: 400 }); }
  const eventi = Array.isArray(corpo) ? corpo : [corpo];
  const sb = createAdminClient();
  const esiti: string[] = [];
  for (const e of eventi.slice(0, 50)) {
    if (!e || typeof e !== "object") { esiti.push("ignorato"); continue; }
    const { data, error } = await sb.rpc("sl_ricevi_evento", { p: e });
    if (error) {
      console.error("smartlead", error.message);
      return NextResponse.json({ ok: false }, { status: 500 }); // Smartlead riprova
    }
    esiti.push(String(data));
  }
  return NextResponse.json({ ok: true, esiti });
}

// Controllo dal browser: /api/smartlead?k=<chiave> dice se la chiave è quella giusta (non salva niente)
export async function GET(req: NextRequest) {
  const impostazione = statoChiave(process.env.SMARTLEAD_WEBHOOK_SECRET);
  const k = req.nextUrl.searchParams.get("k");
  const giusta = chiaveValida(k, process.env.SMARTLEAD_WEBHOOK_SECRET);
  return NextResponse.json({
    impostazione_in_vercel: impostazione,
    chiave_nell_indirizzo: !k ? "assente" : giusta ? "giusta" : "diversa da quella in Vercel",
  }, { headers: { "cache-control": "no-store" } });
}
