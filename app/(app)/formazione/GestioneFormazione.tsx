"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { data, messaggioErrore } from "@/lib/format";
import {
  CATEGORIA_LABEL, DESTINATARI_LABEL, RUOLO_LABEL, destinatariDi,
  type Categoria, type Contenuto, type Destinatari, type Ruolo,
} from "@/lib/types";

type Utente = { id: string; nome: string; email: string; ruolo: Ruolo; attivo: boolean };
type Lettura = { contenuto_id: string; utente_id: string; letto_at: string };

const MAX_BYTE = 50 * 1024 * 1024;
const vuoto = { titolo: "", categoria: "pillola" as Categoria, testo: "", link: "", destinatari: "campo" as Destinatari };

export default function GestioneFormazione({ contenuti, letture, utenti }: { contenuti: Contenuto[]; letture: Lettura[]; utenti: Utente[] }) {
  const router = useRouter();
  const [inModifica, setInModifica] = useState<Contenuto | null>(null);
  const [f, setF] = useState(vuoto);
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [aperto, setAperto] = useState<string | null>(null); // "chi l'ha letto"
  const [pending, start] = useTransition();
  const spazio = contenuti.reduce((a, c) => a + (c.file_byte ?? 0), 0);

  function apri(c: Contenuto | null) {
    setInModifica(c);
    setF(c ? { titolo: c.titolo, categoria: c.categoria, testo: c.testo ?? "", link: c.link ?? "", destinatari: c.destinatari } : vuoto);
    setFile(null);
    setInputKey((k) => k + 1);
    setMsg(null);
    if (c) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function salva(pubblica: boolean) {
    setMsg(null);
    if (!f.titolo.trim()) return setMsg({ ok: false, t: "Il titolo è obbligatorio." });
    if (f.link && !/^https?:\/\//i.test(f.link.trim())) return setMsg({ ok: false, t: "Il link deve iniziare con https://" });
    if (file && file.size > MAX_BYTE) return setMsg({ ok: false, t: "Il file supera i 50 MB: per i video usa un link (YouTube non in elenco o Google Drive)." });
    start(async () => {
      const sb = createClient();
      let caricato: { path: string; nome: string; byte: number } | null = null;
      try {
        if (file) {
          const nomePulito = file.name.normalize("NFD").replace(/[^\w.\-]+/g, "_").slice(-120);
          const path = `${crypto.randomUUID()}/${nomePulito}`;
          const { error } = await sb.storage.from("formazione").upload(path, file, { contentType: file.type || undefined, upsert: false });
          if (error) throw error;
          caricato = { path, nome: file.name, byte: file.size };
        }
        const dati = {
          titolo: f.titolo.trim(), categoria: f.categoria, testo: f.testo.trim() || null, link: f.link.trim() || null,
          destinatari: f.destinatari, pubblicato: pubblica,
          ...(caricato && { file_path: caricato.path, file_nome: caricato.nome, file_byte: caricato.byte }),
        };
        const { error } = inModifica
          ? await sb.from("contenuti").update(dati).eq("id", inModifica.id)
          : await sb.from("contenuti").insert(dati);
        if (error) throw error;
        // file sostituito: tolgo il vecchio
        if (caricato && inModifica?.file_path) await sb.storage.from("formazione").remove([inModifica.file_path]);
        if (pubblica) await sb.rpc("registra_attivita", { p_azione: `ha pubblicato in Formazione: ${dati.titolo}` });
        setMsg({ ok: true, t: pubblica ? "Pubblicato." : "Salvato in bozza." });
        setInModifica(null);
        setF(vuoto);
        setFile(null);
        setInputKey((k) => k + 1);
        router.refresh();
      } catch (e) {
        if (caricato) await sb.storage.from("formazione").remove([caricato.path]);
        setMsg({ ok: false, t: messaggioErrore(e) });
      }
    });
  }

  function cambia(c: Contenuto, campi: Partial<Contenuto>, testo: string) {
    start(async () => {
      const { error } = await createClient().from("contenuti").update(campi).eq("id", c.id);
      if (error) return setMsg({ ok: false, t: error.message });
      setMsg({ ok: true, t: testo });
      router.refresh();
    });
  }

  function elimina(c: Contenuto) {
    if (!confirm(`Eliminare definitivamente "${c.titolo}"${c.file_path ? " e il suo file" : ""}? Se vuoi solo toglierlo agli agenti usa "Archivia".`)) return;
    start(async () => {
      const sb = createClient();
      const { error } = await sb.from("contenuti").delete().eq("id", c.id);
      if (error) return setMsg({ ok: false, t: error.message });
      if (c.file_path) await sb.storage.from("formazione").remove([c.file_path]);
      setMsg({ ok: true, t: "Eliminato." });
      router.refresh();
    });
  }

  const destinatariAttivi = (c: Contenuto) => utenti.filter((u) => destinatariDi(c.destinatari).includes(u.ruolo));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap justify-between items-baseline gap-3">
        <h1 className="text-2xl font-semibold">Formazione</h1>
        <span className="text-sm text-text-secondary">Spazio file usato: {(spazio / 1024 / 1024).toFixed(0)} MB su 1 GB</span>
      </div>

      <div className="grid gap-5 xl:grid-cols-5 items-start">
        <form onSubmit={(e) => { e.preventDefault(); salva(true); }} autoComplete="off" className="card p-5 flex flex-col gap-3.5 xl:col-span-2">
          <h2 className="font-semibold text-lg">{inModifica ? "Modifica contenuto" : "Pubblica un contenuto"}</h2>
          <div><label className="label" htmlFor="c-t">Titolo</label><input id="c-t" required value={f.titolo} onChange={(e) => setF({ ...f, titolo: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="c-cat">Categoria</label>
              <select id="c-cat" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value as Categoria })}>
                {(Object.keys(CATEGORIA_LABEL) as Categoria[]).map((k) => <option key={k} value={k}>{CATEGORIA_LABEL[k]}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="c-per">Per chi</label>
              <select id="c-per" value={f.destinatari} onChange={(e) => setF({ ...f, destinatari: e.target.value as Destinatari })}>
                {(Object.keys(DESTINATARI_LABEL) as Destinatari[]).map((k) => <option key={k} value={k}>{DESTINATARI_LABEL[k]}</option>)}
              </select>
            </div>
          </div>
          <div><label className="label" htmlFor="c-x">Testo</label><textarea id="c-x" className="!min-h-32" value={f.testo} onChange={(e) => setF({ ...f, testo: e.target.value })} /></div>
          <div>
            <label className="label" htmlFor="c-file">Allegato {inModifica?.file_nome ? `(sostituisce ${inModifica.file_nome})` : "(facoltativo)"}</label>
            <input key={inputKey} id="c-file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <p className="text-xs text-text-secondary mt-1">PDF, Word, PowerPoint, Excel o immagini · massimo 50 MB. I file restano privati: si scaricano solo dal CRM.</p>
          </div>
          <div><label className="label" htmlFor="c-link">Link a video o pagina (facoltativo)</label><input id="c-link" type="url" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://youtube.com/…" /></div>
          {msg && <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"} text-sm`}>{msg.t}</div>}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={pending}>{pending ? "Salvo…" : "Pubblica"}</button>
            <button type="button" className="btn" disabled={pending} onClick={() => salva(false)}>Salva in bozza</button>
            {inModifica && <button type="button" className="btn" onClick={() => apri(null)}>Annulla</button>}
          </div>
        </form>

        <section className="card overflow-x-auto xl:col-span-3">
          <div className="p-4 pb-1"><h2 className="font-semibold">Contenuti</h2></div>
          <table className="tabella">
            <thead><tr><th>Titolo</th><th>Per chi</th><th>Data</th><th>Letto da</th><th></th></tr></thead>
            <tbody>
              {contenuti.map((c) => {
                const dest = destinatariAttivi(c);
                const chi = new Map(letture.filter((l) => l.contenuto_id === c.id).map((l) => [l.utente_id, l.letto_at]));
                const letti = dest.filter((u) => chi.has(u.id)).length;
                return (
                  <tr key={c.id} className={c.archiviato ? "opacity-60" : ""}>
                    <td>
                      <Link href={`/formazione/${c.id}`} className="font-medium">{c.titolo}</Link>
                      <div className="flex flex-wrap gap-1 mt-1">
                        <span className="tag">{CATEGORIA_LABEL[c.categoria]}</span>
                        {!c.pubblicato && <span className="tag tag-warn">bozza</span>}
                        {c.archiviato && <span className="tag">archiviato</span>}
                        {c.file_nome && <span className="tag">📎 file</span>}
                        {c.link && <span className="tag">link</span>}
                      </div>
                    </td>
                    <td className="text-sm">{DESTINATARI_LABEL[c.destinatari]}</td>
                    <td className="text-sm whitespace-nowrap">{data(c.pubblicato_at ?? c.created_at)}</td>
                    <td className="text-sm whitespace-nowrap">
                      {c.pubblicato ? <>{letti} su {dest.length} <button className="text-xs text-accent-text underline ml-1" onClick={() => setAperto(aperto === c.id ? null : c.id)}>chi?</button></> : "—"}
                      {aperto === c.id && (
                        <ul className="mt-2 flex flex-col gap-0.5 text-xs">
                          {dest.map((u) => (
                            <li key={u.id}>{chi.has(u.id) ? "✓" : "·"} {u.nome || u.email} <span className="text-text-secondary">{chi.has(u.id) ? data(chi.get(u.id)) : `non ancora (${RUOLO_LABEL[u.ruolo].toLowerCase()})`}</span></li>
                          ))}
                          {dest.length === 0 && <li className="text-text-secondary">Nessun utente attivo con questo ruolo.</li>}
                        </ul>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1 justify-end">
                        <button className="btn btn-sm" onClick={() => apri(c)} disabled={pending}>Modifica</button>
                        {!c.pubblicato
                          ? <button className="btn btn-sm" onClick={() => cambia(c, { pubblicato: true }, "Pubblicato.")} disabled={pending}>Pubblica</button>
                          : c.archiviato
                            ? <button className="btn btn-sm" onClick={() => cambia(c, { archiviato: false }, "Di nuovo visibile.")} disabled={pending}>Ripristina</button>
                            : <button className="btn btn-sm" onClick={() => cambia(c, { archiviato: true }, "Archiviato: gli agenti non lo vedono più.")} disabled={pending}>Archivia</button>}
                        <button className="btn btn-sm btn-danger" onClick={() => elimina(c)} disabled={pending} aria-label={`Elimina ${c.titolo}`}>✕</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {contenuti.length === 0 && <tr><td colSpan={5} className="text-text-secondary">Ancora nessun contenuto: pubblica la prima pillola.</td></tr>}
            </tbody>
          </table>
          <p className="text-xs text-text-secondary p-4 pt-2">&quot;Archivia&quot; toglie il contenuto ad agenti e incaricati senza cancellarlo.</p>
        </section>
      </div>
    </div>
  );
}
