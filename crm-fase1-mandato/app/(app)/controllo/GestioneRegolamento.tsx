"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { dataOra, giorno, nomeFile, oggiIso } from "@/lib/format";
import { apriAllegato } from "../clienti/SchedaCliente";

export type Regolamento = { id: string; versione: string; in_vigore_dal: string; nota: string | null; file_path: string; file_nome: string | null; created_at: string };
type Persona = { id: string; nome: string; confermato_at: string | null };

export default function GestioneRegolamento({ versioni, persone }: { versioni: Regolamento[]; persone: Persona[] }) {
  const router = useRouter();
  const [aperto, setAperto] = useState(false);
  const [f, setF] = useState({ versione: "", in_vigore_dal: oggiIso(), nota: "" });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const attuale = versioni[0] ?? null;
  const confermate = persone.filter((p) => p.confermato_at).length;

  function pubblica(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!file) return setErr("Scegli il PDF del regolamento.");
    if (!/\.pdf$/i.test(file.name) || file.size > 10 * 1024 * 1024) return setErr("Serve un PDF fino a 10 MB.");
    if (!confirm(`Pubblicare la versione ${f.versione}? Al prossimo accesso agenti e incaricati dovranno confermarla prima di usare il CRM.`)) return;
    start(async () => {
      const sb = createClient();
      const path = `regolamento/${crypto.randomUUID()}/${nomeFile(file.name)}`;
      const { error: eUp } = await sb.storage.from("allegati").upload(path, file, { upsert: false, contentType: "application/pdf" });
      if (eUp) return setErr(`PDF non caricato: ${eUp.message}`);
      const { error } = await sb.from("regolamenti").insert({ versione: f.versione.trim(), in_vigore_dal: f.in_vigore_dal, nota: f.nota.trim() || null, file_path: path, file_nome: file.name, file_byte: file.size });
      if (error) return setErr(error.message);
      await sb.rpc("registra_attivita", { p_azione: `ha pubblicato il regolamento aziendale versione ${f.versione.trim()}` });
      setAperto(false);
      setF({ versione: "", in_vigore_dal: oggiIso(), nota: "" });
      setFile(null);
      router.refresh();
    });
  }

  return (
    <section className="card p-5 flex flex-col gap-3">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="font-semibold">Regolamento aziendale</h2>
        {!aperto && <button className="btn btn-sm" onClick={() => setAperto(true)}>+ Nuova versione (PDF)</button>}
      </div>
      {attuale ? (
        <div className="text-sm">
          In vigore: <button type="button" className="text-accent-text underline" onClick={() => apriAllegato(attuale.file_path)}>versione {attuale.versione}</button> del {giorno(attuale.in_vigore_dal)} · pubblicata il {dataOra(attuale.created_at)} ·{" "}
          <strong>confermata da {confermate} su {persone.length}</strong> agenti e incaricati attivi
        </div>
      ) : (
        <p className="text-sm text-text-secondary">Nessun regolamento pubblicato: agenti e incaricati usano il CRM senza conferma. Quando pubblichi un PDF, dovranno confermarlo al prossimo accesso.</p>
      )}

      {aperto && (
        <form onSubmit={pubblica} className="grid sm:grid-cols-3 gap-3 p-3 bg-surface-muted rounded-lg">
          <div><label className="label" htmlFor="r-ver">Versione</label><input id="r-ver" required maxLength={60} value={f.versione} onChange={(e) => setF({ ...f, versione: e.target.value })} placeholder="es. 3 del 15/12/2026" /></div>
          <div><label className="label" htmlFor="r-dal">In vigore dal</label><input id="r-dal" type="date" required value={f.in_vigore_dal} onChange={(e) => setF({ ...f, in_vigore_dal: e.target.value })} /></div>
          <div><label className="label" htmlFor="r-pdf">PDF</label><input id="r-pdf" type="file" required accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          <div className="sm:col-span-3"><label className="label" htmlFor="r-nota">Cosa cambia (lo leggono gli utenti)</label><input id="r-nota" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} /></div>
          {err && <div className="avviso avviso-err sm:col-span-3 text-sm">{err}</div>}
          <p className="sm:col-span-3 text-xs text-text-secondary">Le versioni pubblicate non si possono modificare né cancellare: restano in archivio con le conferme.</p>
          <div className="sm:col-span-3 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pending}>Pubblica versione</button>
            <button type="button" className="btn btn-sm" onClick={() => setAperto(false)}>Annulla</button>
          </div>
        </form>
      )}

      {attuale && persone.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-text-secondary">Chi ha confermato la versione {attuale.versione}</summary>
          <ul className="mt-2 flex flex-col gap-0.5">
            {persone.map((p) => (
              <li key={p.id}>{p.nome}: {p.confermato_at ? dataOra(p.confermato_at) : <span className="tag tag-warn">non ancora</span>}</li>
            ))}
          </ul>
        </details>
      )}
      {versioni.length > 1 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-text-secondary">Versioni precedenti</summary>
          <ul className="mt-2 flex flex-col gap-0.5">
            {versioni.slice(1).map((v) => (
              <li key={v.id}><button type="button" className="text-accent-text underline" onClick={() => apriAllegato(v.file_path)}>Versione {v.versione}</button> · in vigore dal {giorno(v.in_vigore_dal)}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
