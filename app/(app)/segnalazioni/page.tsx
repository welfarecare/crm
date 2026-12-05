import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { data } from "@/lib/format";
import { STATO_SEGNALAZIONE_LABEL, TIPO_SEGNALAZIONE_LABEL, type Segnalazione } from "@/lib/types";
import NuovaSegnalazione from "./NuovaSegnalazione";

export default async function SegnalazioniPage() {
  const p = await richiediProfilo(["agente", "incaricato"]);
  const supabase = await createClient();
  const { data: righe } = await supabase.from("segnalazioni").select("*").eq("utente_id", p.id).order("created_at", { ascending: false }).limit(100);
  const lista = (righe ?? []) as Segnalazione[];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Segnalazioni</h1>
        <p className="text-sm text-text-secondary max-w-3xl">
          Un&apos;azienda interessata a un evento aziendale, una notizia su un&apos;azienda (cliente o no) o qualcosa da far sapere alla direzione: scrivilo qui, arriva direttamente all&apos;amministratore. I clienti non li inserisci tu: decide la direzione.
        </p>
      </div>
      <div className="grid gap-5 xl:grid-cols-5 items-start">
        <div className="xl:col-span-2"><NuovaSegnalazione /></div>
        <section className="card overflow-x-auto xl:col-span-3">
          <div className="p-4 pb-1"><h2 className="font-semibold">Le mie segnalazioni</h2></div>
          <table className="tabella">
            <thead><tr><th>Data</th><th>Segnalazione</th><th>Stato</th></tr></thead>
            <tbody>
              {lista.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap text-sm">{data(s.created_at)}</td>
                  <td>
                    <div className="text-xs text-text-secondary">{TIPO_SEGNALAZIONE_LABEL[s.tipo]}</div>
                    <div className="font-medium">{[s.azienda, s.comune].filter(Boolean).join(" · ") || s.testo.slice(0, 80)}</div>
                    {s.azienda && <div className="text-sm text-text-secondary line-clamp-2">{s.testo}</div>}
                  </td>
                  <td>
                    <span className={`tag ${s.stato === "nuova" ? "tag-warn" : s.stato === "in_carico" ? "tag-blue" : ""}`}>{STATO_SEGNALAZIONE_LABEL[s.stato]}</span>
                    {s.risposta && <div className="text-xs text-text-secondary mt-1 max-w-56">&ldquo;{s.risposta}&rdquo; – Direzione</div>}
                  </td>
                </tr>
              ))}
              {lista.length === 0 && <tr><td colSpan={3} className="text-text-secondary">Non hai ancora mandato segnalazioni.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
