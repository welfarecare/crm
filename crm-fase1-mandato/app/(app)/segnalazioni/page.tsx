import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dataOra, giorno, piuMesi } from "@/lib/format";
import { STATI_APERTI, STATO_SEGNALAZIONE_LABEL, TIPO_SEGNALAZIONE_LABEL, type Segnalazione } from "@/lib/types";
import ApriAllegato from "./ApriAllegato";
import NuovaSegnalazione from "./NuovaSegnalazione";

export default async function SegnalazioniPage() {
  const p = await richiediProfilo(["agente", "incaricato"]);
  const supabase = await createClient();
  const { data: righe } = await supabase.from("segnalazioni").select("*").eq("utente_id", p.id).order("created_at", { ascending: false }).limit(100);
  const lista = (righe ?? []) as Segnalazione[];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Richieste e segnalazioni</h1>
        <p className="text-sm text-text-secondary max-w-3xl">
          Hai un&apos;azienda interessata a un evento aziendale? Raccogli le sue esigenze e mandale qui come <strong>richiesta di preventivo</strong>: il preventivo lo prepara la direzione, tu non anticipare prezzi o condizioni. Data e ora di invio restano registrate e non si possono modificare: è la prova della tua trattativa. Puoi mandare anche informazioni su un&apos;azienda o altre comunicazioni alla direzione.
        </p>
      </div>
      <div className="grid gap-5 xl:grid-cols-5 items-start">
        <div className="xl:col-span-2"><NuovaSegnalazione /></div>
        <section className="card overflow-x-auto xl:col-span-3">
          <div className="p-4 pb-1"><h2 className="font-semibold">Le mie richieste e segnalazioni</h2></div>
          <table className="tabella">
            <thead><tr><th>Data</th><th>Segnalazione</th><th>Stato</th></tr></thead>
            <tbody>
              {lista.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap text-sm">{dataOra(s.created_at)}</td>
                  <td>
                    <div className="text-xs text-text-secondary">{TIPO_SEGNALAZIONE_LABEL[s.tipo]}</div>
                    <div className="font-medium">{[s.azienda, s.comune].filter(Boolean).join(" · ") || s.testo.slice(0, 80)}</div>
                    {s.azienda && <div className="text-sm text-text-secondary line-clamp-2">{s.testo}</div>}
                    {s.file_path && <ApriAllegato path={s.file_path} nome={s.file_nome} />}
                    {s.gia_riservata && <div className="text-xs text-text-secondary mt-0.5">Al momento dell&apos;invio l&apos;azienda era già riservata alla direzione.</div>}
                  </td>
                  <td>
                    <span className={`tag ${s.stato === "nuova" ? "tag-warn" : s.stato === "chiusa" || s.stato === "non_andato" ? "" : "tag-blue"}`}>{STATO_SEGNALAZIONE_LABEL[s.stato]}</span>
                    {s.tipo === "trattativa" && STATI_APERTI.includes(s.stato) && <div className="text-xs text-text-secondary mt-1">Senza nuovi passaggi decade il {giorno(piuMesi(s.ultima_attivita, 12))}</div>}
                    {s.risposta && <div className="text-xs text-text-secondary mt-1 max-w-56">&ldquo;{s.risposta}&rdquo; – Direzione</div>}
                  </td>
                </tr>
              ))}
              {lista.length === 0 && <tr><td colSpan={3} className="text-text-secondary">Non hai ancora mandato richieste o segnalazioni.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
