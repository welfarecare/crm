"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { CAMPI_IMPORT, analizza, leggiFile, pulisciRiga, type Analisi } from "@/lib/leggiFile";
import { messaggioErrore, numero } from "@/lib/format";

type Riepilogo = { nuovi: number; aggiornati: number; non_attivi: number; scartati: number; incaricati_non_trovati: string[] };
const VUOTO: Riepilogo = { nuovi: 0, aggiornati: 0, non_attivi: 0, scartati: 0, incaricati_non_trovati: [] };
const LOTTO = 500;
const PILOTA = 20;
const SOGLIA_PILOTA = 50; // sopra questa soglia si propone prima una prova

const somma = (a: Riepilogo, b: Riepilogo): Riepilogo => ({
  nuovi: a.nuovi + b.nuovi, aggiornati: a.aggiornati + b.aggiornati, non_attivi: a.non_attivi + b.non_attivi, scartati: a.scartati + b.scartati,
  incaricati_non_trovati: [...new Set([...a.incaricati_non_trovati, ...(b.incaricati_non_trovati ?? [])])],
});
const chiaveMappa = (t: string[]) => `wc-clienti-mappatura:${t.join("|")}`;
const etichetta = (k: string) => CAMPI_IMPORT.find((c) => c.k === k)?.label ?? k;

export default function ImportClienti() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [inputKey, setInputKey] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [an, setAn] = useState<Analisi | null>(null);
  const [mappa, setMappa] = useState<string[]>([]);
  const [pilota, setPilota] = useState(false);
  const [fatti, setFatti] = useState(0); // righe già importate (dopo la prova)
  const [anteprima, setAnteprima] = useState<Riepilogo | null>(null);
  const [risultato, setRisultato] = useState<Riepilogo | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tutte = (a: Analisi | null, m: string[]) => (a ? a.dati.map((r) => pulisciRiga(r, m, "")).filter((r) => r.ragione_sociale) : []);
  const daFare = (a: Analisi | null, m: string[], pil: boolean, giaFatti: number) => {
    const resto = tutte(a, m).slice(giaFatti);
    return pil ? resto.slice(0, PILOTA) : resto;
  };

  async function esegui(prova: boolean, opz?: { a?: Analisi; m?: string[]; pil?: boolean; gia?: number }) {
    const a = opz?.a ?? an;
    const m = opz?.m ?? mappa;
    const pil = opz?.pil ?? pilota;
    const gia = opz?.gia ?? fatti;
    if (!a) return;
    if (!m.includes("ragione_sociale")) { setAnteprima(null); return setErrore("Non trovo la colonna con il nome dell'azienda: indicala in “Modifica abbinamento”."); }
    setErrore(null);
    setBusy(true);
    try {
      const dati = daFare(a, m, pil, gia);
      let tot = VUOTO;
      for (let i = 0; i < dati.length; i += LOTTO) {
        const { data, error } = await supabase.rpc("importa_clienti", { p_righe: dati.slice(i, i + LOTTO), p_anteprima: prova });
        if (error) throw error;
        tot = somma(tot, data as Riepilogo);
      }
      if (prova) setAnteprima(tot);
      else {
        setRisultato(tot);
        setAnteprima(null);
        setFatti(gia + dati.length);
        await supabase.rpc("registra_attivita", {
          p_azione: `ha importato “${file?.name}”: ${tot.nuovi} clienti nuovi, ${tot.aggiornati} già presenti${pil ? " (prova)" : ""}`,
        });
        router.refresh();
      }
    } catch (e) {
      setErrore(messaggioErrore(e));
    } finally {
      setBusy(false);
    }
  }

  async function scegliFile(f: File | null) {
    setErrore(null); setAnteprima(null); setRisultato(null); setAn(null); setFatti(0);
    setFile(f);
    if (!f) return;
    setBusy(true);
    try {
      const a = analizza((await leggiFile(f)).righe);
      let m = a.mappa;
      try {
        const salvata = localStorage.getItem(chiaveMappa(a.titoli));
        if (salvata) { const s = JSON.parse(salvata) as string[]; if (s.length === m.length) m = s; }
      } catch { /* niente */ }
      if (a.dati.length === 0) throw new Error("Non ho trovato righe con il nome di un'azienda.");
      const pil = a.dati.length > SOGLIA_PILOTA;
      setAn(a); setMappa(m); setPilota(pil);
      setBusy(false);
      await esegui(true, { a, m, pil, gia: 0 });
    } catch (e) {
      setErrore(messaggioErrore(e));
      setBusy(false);
    }
  }

  function cambiaMappa(i: number, v: string) {
    const m = [...mappa];
    if (v && v !== "note") m.forEach((x, j) => { if (x === v) m[j] = ""; });
    m[i] = v;
    setMappa(m);
    try { if (an) localStorage.setItem(chiaveMappa(an.titoli), JSON.stringify(m)); } catch { /* niente */ }
    esegui(true, { m });
  }

  function ricomincia() {
    setFile(null); setAn(null); setMappa([]); setAnteprima(null); setRisultato(null); setErrore(null); setFatti(0);
    setInputKey((k) => k + 1);
  }

  const totRighe = tutte(an, mappa).length;
  const esempio = tutte(an, mappa).slice(0, 6);
  const quante = daFare(an, mappa, pilota, fatti).length;
  const restano = totRighe - fatti;

  return (
    <section className="card p-5 flex flex-col gap-4">
      <div>
        <h2 className="font-semibold text-lg">Da un file Excel o CSV</h2>
        <p className="text-sm text-text-secondary">Titoli, legende e colonne in più vengono riconosciuti da soli. I clienti già presenti (stessa P.IVA, o stesso nome e comune) vengono completati, non duplicati.</p>
      </div>
      <div>
        <label className="label" htmlFor="file">File</label>
        <input key={inputKey} id="file" type="file" accept=".xlsx,.csv,.txt" disabled={busy} onChange={(e) => scegliFile(e.target.files?.[0] ?? null)} />
      </div>

      {errore && <div className="avviso avviso-err text-sm">{errore}</div>}
      {busy && !an && <p className="text-sm text-text-secondary">Leggo il file…</p>}

      {an && !risultato && (
        <>
          <div className="text-sm">
            <strong>Ho trovato {numero(totRighe)} clienti</strong>{" "}
            <span className="text-text-secondary">· {an.rigaTitoli >= 0 ? `titoli alla riga ${an.rigaTitoli + 1}` : "colonne riconosciute dal contenuto"}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[...new Set(mappa.filter(Boolean))].map((k) => <span key={k} className="tag tag-blue">{etichetta(k)}</span>)}
          </div>
          <div className="overflow-x-auto border border-border rounded-lg">
            <table className="tabella">
              <thead><tr><th>Azienda</th><th>Comune / Regione</th><th>Cliente di</th><th>Referente</th><th>Dal</th></tr></thead>
              <tbody>
                {esempio.map((r, i) => (
                  <tr key={i}>
                    <td className="font-medium">{r.ragione_sociale}</td>
                    <td>{[r.comune, r.regione].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{r.cliente_di ?? <span className="text-text-secondary">direzionale</span>}</td>
                    <td>{r.referente_nome ?? "—"}{r.referente_ruolo ? <span className="text-text-secondary"> · {r.referente_ruolo}</span> : null}</td>
                    <td className="whitespace-nowrap">{r.diretto_dal ?? <span className="text-text-secondary">oggi</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <details className="text-sm">
            <summary className="cursor-pointer text-accent-text">Modifica abbinamento delle colonne</summary>
            <div className="overflow-x-auto mt-2">
              <table className="tabella">
                <thead><tr><th>Colonna nel file</th><th>Esempio</th><th>Diventa</th></tr></thead>
                <tbody>
                  {an.titoli.map((t, i) => (
                    <tr key={i}>
                      <td>{t}</td>
                      <td className="text-text-secondary max-w-48 truncate">{an.dati.find((r) => r[i])?.[i] ?? "—"}</td>
                      <td className="min-w-48">
                        <label className="sr-only" htmlFor={`m-${i}`}>Campo per {t}</label>
                        <select id={`m-${i}`} value={mappa[i] ?? ""} disabled={busy} onChange={(e) => cambiaMappa(i, e.target.value)}>
                          <option value="">Non importare</option>
                          {CAMPI_IMPORT.map((c) => <option key={c.k} value={c.k}>{c.label}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-text-secondary mt-2">Le correzioni vengono ricordate per i file con le stesse colonne. Le colonne di testo non riconosciute finiscono nelle note.</p>
            </div>
          </details>

          {restano > PILOTA && (
            <fieldset className="flex flex-wrap gap-4 text-sm">
              <legend className="sr-only">Quanto importare</legend>
              <label className="flex gap-2"><input type="radio" name="q" checked={pilota} disabled={busy} onChange={() => { setPilota(true); esegui(true, { pil: true }); }} /> Prova: {fatti ? "i prossimi" : "i primi"} {PILOTA}</label>
              <label className="flex gap-2"><input type="radio" name="q" checked={!pilota} disabled={busy} onChange={() => { setPilota(false); esegui(true, { pil: false }); }} /> {fatti ? "Tutti i rimanenti" : "Tutto il file"} ({numero(restano)})</label>
            </fieldset>
          )}
          {busy && <p className="text-sm text-text-secondary">Controllo con l&apos;elenco…</p>}
          {anteprima && !busy && <Riassunto r={anteprima} finale={false} />}
          <div className="flex gap-2 flex-wrap">
            <button className="btn btn-primary" disabled={busy || !anteprima || anteprima.nuovi + anteprima.aggiornati === 0} onClick={() => esegui(false)}>
              Importa {numero(quante)} clienti
            </button>
            <button className="btn" disabled={busy} onClick={ricomincia}>Annulla</button>
          </div>
        </>
      )}

      {risultato && (
        <>
          <Riassunto r={risultato} finale />
          <div className="flex gap-2 flex-wrap">
            <Link className="btn btn-primary" href="/clienti">Vai all&apos;elenco</Link>
            {fatti < totRighe && (
              <button className="btn" onClick={() => { setRisultato(null); setPilota(false); esegui(true, { pil: false }); }}>
                Controlla i {numero(totRighe - fatti)} rimanenti
              </button>
            )}
            <button className="btn" onClick={ricomincia}>Importa un altro file</button>
          </div>
        </>
      )}
    </section>
  );
}

function Riassunto({ r, finale }: { r: Riepilogo; finale: boolean }) {
  return (
    <div className={`rounded-lg p-4 text-sm ${finale ? "bg-accent-bg text-accent-text" : "bg-surface-muted"}`}>
      <div className="font-semibold mb-1.5">{finale ? "Import completato" : "Cosa succederà"}</div>
      <ul className="flex flex-col gap-0.5">
        <li>Clienti nuovi: <strong>{numero(r.nuovi)}</strong></li>
        <li>Già presenti (completati, non duplicati): <strong>{numero(r.aggiornati)}</strong></li>
        {r.non_attivi > 0 && <li>Ex clienti, lasciati come sono: <strong>{numero(r.non_attivi)}</strong></li>}
        {r.scartati > 0 && <li>Righe senza nome scartate: <strong>{numero(r.scartati)}</strong></li>}
      </ul>
      {r.incaricati_non_trovati.length > 0 && (
        <div className="avviso avviso-warn mt-2 text-sm">
          Questi nomi della colonna &quot;Cliente di&quot; non corrispondono a nessun agente o incaricato del CRM: <strong>{r.incaricati_non_trovati.join(", ")}</strong>.
          {finale ? " Per quei clienti indicalo dalla scheda." : " Crea prima gli utenti nel Centro di controllo (o correggi il nome nel file), poi importa: altrimenti quei clienti entrano come direzionali."}
        </div>
      )}
      {!finale && <p className="text-xs mt-2 opacity-80">Data &quot;cliente dal&quot;: dal file, o oggi se manca.</p>}
    </div>
  );
}
