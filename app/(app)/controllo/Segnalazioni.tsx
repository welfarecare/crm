"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { giornoOra } from "@/lib/format";
import { RUOLO_LABEL, STATO_SEGNALAZIONE_LABEL, TIPO_SEGNALAZIONE_LABEL, type Ruolo, type Segnalazione, type StatoSegnalazione } from "@/lib/types";

type Riga = Segnalazione & { autore: { nome: string; ruolo: Ruolo } | null };

export default function Segnalazioni({ righe }: { righe: Riga[] }) {
  const router = useRouter();
  const [vediChiuse, setVediChiuse] = useState(false);
  const [risposte, setRisposte] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const aperte = righe.filter((s) => s.stato !== "chiusa");
  const chiuse = righe.filter((s) => s.stato === "chiusa");
  const nuove = righe.filter((s) => s.stato === "nuova").length;

  function aggiorna(s: Riga, stato: StatoSegnalazione) {
    start(async () => {
      const { error } = await createClient().rpc("aggiorna_segnalazione", { p_id: s.id, p_stato: stato, p_risposta: risposte[s.id] ?? null, p_cliente: null });
      if (error) return setErr(error.message);
      setRisposte({ ...risposte, [s.id]: "" });
      router.refresh();
    });
  }

  const riga = (s: Riga) => (
    <tr key={s.id} className={s.stato === "nuova" ? "bg-[#fffdf6]" : ""}>
      <td className="whitespace-nowrap text-sm">{giornoOra(s.created_at)}</td>
      <td className="text-sm">{s.autore?.nome ?? "—"}<div className="text-xs text-text-secondary">{s.autore ? RUOLO_LABEL[s.autore.ruolo] : ""}</div></td>
      <td className="min-w-72">
        <div className="text-xs text-text-secondary">{TIPO_SEGNALAZIONE_LABEL[s.tipo]}</div>
        {s.azienda && <div className="font-medium">{[s.azienda, s.comune, s.dipendenti != null ? `~${s.dipendenti} dip.` : ""].filter(Boolean).join(" · ")}</div>}
        {(s.referente || s.contatto) && <div className="text-sm">{[s.referente, s.contatto].filter(Boolean).join(" · ")}</div>}
        {(s.evento || s.periodo) && <div className="text-sm">{[s.evento && `Evento: ${s.evento}`, s.periodo && `Periodo: ${s.periodo}`].filter(Boolean).join(" · ")}</div>}
        <div className="text-sm text-text-secondary whitespace-pre-line mt-0.5">{s.testo}</div>
        {s.risposta && <div className="text-xs mt-1">Risposta: &ldquo;{s.risposta}&rdquo;</div>}
        {s.cliente_id && <Link href={`/clienti?stato=tutti&c=${s.cliente_id}`} className="text-xs">→ inserito come cliente</Link>}
      </td>
      <td><span className={`tag ${s.stato === "nuova" ? "tag-warn" : s.stato === "in_carico" ? "tag-blue" : ""}`}>{s.stato === "nuova" ? "Nuova" : STATO_SEGNALAZIONE_LABEL[s.stato]}</span></td>
      <td className="min-w-60">
        {s.stato !== "chiusa" && (
          <div className="flex flex-col gap-1.5">
            <label className="sr-only" htmlFor={`r-${s.id}`}>Risposta a chi ha segnalato</label>
            <input id={`r-${s.id}`} value={risposte[s.id] ?? ""} onChange={(e) => setRisposte({ ...risposte, [s.id]: e.target.value })} placeholder="Risposta breve (facoltativa)" className="!min-h-9 !text-[13px]" />
            <div className="flex flex-wrap gap-1">
              {s.stato === "nuova" && <button className="btn btn-sm" onClick={() => aggiorna(s, "in_carico")} disabled={pending}>Prendi in carico</button>}
              {s.tipo === "trattativa" && !s.cliente_id && <Link className="btn btn-sm" href={`/nuovo?segnalazione=${s.id}`}>Inserisci come cliente</Link>}
              <button className="btn btn-sm" onClick={() => aggiorna(s, "chiusa")} disabled={pending}>Chiudi</button>
            </div>
          </div>
        )}
        {s.stato === "chiusa" && <button className="btn btn-sm" onClick={() => aggiorna(s, "in_carico")} disabled={pending}>Riapri</button>}
      </td>
    </tr>
  );

  return (
    <section className="card overflow-x-auto">
      <div className="p-4 pb-1 flex items-center gap-2">
        <h2 className="font-semibold">Segnalazioni da agenti e incaricati</h2>
        {nuove > 0 && <span className="tag tag-warn">{nuove} {nuove === 1 ? "nuova" : "nuove"}</span>}
      </div>
      {err && <div className="avviso avviso-err m-4 text-sm">{err}</div>}
      <table className="tabella">
        <thead><tr><th>Data</th><th>Da</th><th>Segnalazione</th><th>Stato</th><th></th></tr></thead>
        <tbody>
          {aperte.map(riga)}
          {aperte.length === 0 && <tr><td colSpan={5} className="text-text-secondary">Nessuna segnalazione aperta.</td></tr>}
          {vediChiuse && chiuse.map(riga)}
        </tbody>
      </table>
      <div className="p-4 pt-2 flex flex-wrap justify-between gap-2 text-xs text-text-secondary">
        <span>La risposta breve la vede chi ha segnalato, accanto allo stato. &quot;Inserisci come cliente&quot; apre il modulo già compilato.</span>
        {chiuse.length > 0 && <button className="underline" onClick={() => setVediChiuse(!vediChiuse)}>{vediChiuse ? "Nascondi" : "Mostra"} le chiuse ({chiuse.length})</button>}
      </div>
    </section>
  );
}
