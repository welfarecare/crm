"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { dataOra, giorno, oggiIso, piuMesi } from "@/lib/format";
import { TIPO_ABBINATO, type Risposta } from "./tipi";

export default function Valutare({ risposte }: { risposte: Risposta[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [nomi, setNomi] = useState<Record<string, string>>({});

  if (!risposte.length) return <div className="card p-6 text-center text-text-secondary">Nessuna risposta da valutare.</div>;

  function chiama(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setErr(null);
    start(async () => {
      const { error } = await fn();
      if (error) return setErr(error.message);
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {err && <p className="text-sm text-[#b42318]" role="alert">{err}</p>}
      {risposte.map((r) => {
        const c = r.contatto;
        const dataRisposta = r.ricevuta_at.slice(0, 10) > oggiIso() ? oggiIso() : r.ricevuta_at.slice(0, 10);
        const bloccata = c?.abbinamento === "sicuro" && (c.abbinato_tipo === "incaricato" || c.abbinato_tipo === "richiesta");
        const nome = nomi[r.id] ?? c?.azienda ?? "";
        return (
          <div key={r.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="tag tag-warn">Da valutare</span>{" "}
                <strong>{c?.azienda ?? "Azienda senza nome"}</strong>
                {c?.dominio && <span className="text-text-secondary"> · {c.dominio}</span>}
              </div>
              <div className="text-xs text-text-secondary">
                Risposta del {dataOra(r.ricevuta_at)}{c?.campagna ? ` · campagna “${c.campagna}”` : ""}{c?.passo ? `, mail ${c.passo}` : ""}
              </div>
            </div>
            <div className="text-sm mt-1">
              Da: {[c?.nome, c?.email].filter(Boolean).join(" · ")}
              {r.categoria && <span className="text-text-secondary"> · categoria Smartlead: {r.categoria}</span>}
            </div>
            <blockquote className="mt-2 border-l-2 border-border pl-3 text-sm whitespace-pre-line max-h-60 overflow-auto">{r.testo || "(testo non ricevuto: aprila in Smartlead)"}</blockquote>
            {c?.abbinamento === "sicuro" && c.abbinato_nome && (
              <p className={`text-sm mt-2 ${bloccata ? "text-[#b42318]" : ""}`}>
                Nel CRM: {c.abbinato_nome} ({TIPO_ABBINATO[c.abbinato_tipo ?? ""] ?? c.abbinato_tipo}).
                {bloccata && " È di un incaricato: non si può approvare come trattativa della direzione."}
              </p>
            )}
            {c?.abbinamento === "dubbio" && <p className="text-sm mt-2">Possibile corrispondenza con {c.abbinato_nome}: verifica in “Abbinamenti dubbi”. Se approvi ora, la risposta va sulla scheda con lo stesso dominio o nome, se c&apos;è.</p>}
            {!bloccata && (
              <p className="text-sm mt-2 text-text-secondary">
                Se approvi: diventa <strong>In trattativa</strong>, vincola gli incaricati da adesso, riservata fino al <strong>{giorno(piuMesi(dataRisposta, 12))}</strong>. La risposta resta nella scheda come prova.
              </p>
            )}
            <div className="flex flex-wrap items-end gap-2 mt-3">
              {!bloccata && (
                <>
                  <label className="text-xs">
                    <span className="block text-text-secondary">Ragione sociale nel CRM</span>
                    <input value={nome} onChange={(e) => setNomi({ ...nomi, [r.id]: e.target.value })} className="!min-h-9 !text-[13px] w-64" maxLength={200} />
                  </label>
                  <button className="btn btn-primary btn-sm" disabled={pending || nome.trim().length < 2}
                    onClick={() => chiama(() => createClient().rpc("sl_approva", { p_risposta: r.id, p_ragione_sociale: nome.trim() || null }))}>
                    Approva: In trattativa
                  </button>
                </>
              )}
              <button className="btn btn-sm" disabled={pending} onClick={() => chiama(() => createClient().rpc("sl_decidi", { p_risposta: r.id, p_esito: "scartata" }))}>Scarta (resta Contattata)</button>
              <button className="btn btn-sm" disabled={pending}
                onClick={() => { if (confirm("Segnare come non interessata? Resta esclusa dalle mail per 12 mesi.")) chiama(() => createClient().rpc("sl_decidi", { p_risposta: r.id, p_esito: "non_interessata" })); }}>
                Non interessata
              </button>
              <a className="btn btn-sm" href="https://app.smartlead.ai/app/master-inbox" target="_blank" rel="noopener noreferrer">Apri in Smartlead</a>
            </div>
          </div>
        );
      })}
      <p className="text-xs text-text-secondary">Arrivano qui tutte le risposte scritte da una persona, tranne i no, le disiscrizioni e le risposte automatiche (fuori ufficio, rimbalzi).</p>
    </div>
  );
}
