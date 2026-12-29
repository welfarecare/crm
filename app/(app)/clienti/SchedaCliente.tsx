"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { data, dataOra, giorniA, giorno, nomeFile, oggiIso, piuMesi } from "@/lib/format";
import {
  AMBITO_LABEL, CAMPO_LABEL, MESI_RISERVA, STATO_RISERVA_LABEL, STATO_SEGNALAZIONE_LABEL,
  type Ambito, type Attivita, type Cliente, type Referente, type RichiestaAzienda, type StatoRiserva,
} from "@/lib/types";

export type Modifica = { campo: string; valore_vecchio: string | null; valore_nuovo: string | null; fonte: string; created_at: string; utente: { nome: string } | null };

type Props = {
  cliente: Cliente & { autore: { nome: string } | null };
  referenti: Referente[];
  modifiche: Modifica[];
  attivita: Attivita[];
  richieste: RichiestaAzienda[];
  gestisce: boolean;
  chiudi: string;
};

const CAMPI: { k: keyof Cliente; label: string; tipo?: string; largo?: boolean }[] = [
  { k: "ragione_sociale", label: "Ragione sociale", largo: true },
  { k: "piva", label: "P.IVA" },
  { k: "indirizzo", label: "Indirizzo", largo: true },
  { k: "comune", label: "Comune" },
  { k: "provincia", label: "Provincia" },
  { k: "regione", label: "Regione" },
  { k: "cap", label: "CAP" },
  { k: "telefono", label: "Telefono" },
  { k: "email", label: "Mail", tipo: "email" },
  { k: "sito", label: "Sito" },
  { k: "dominio", label: "Dominio web (per escluderla dalle mail)" },
];

export const TIPI_ALLEGATO = ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.eml,.msg,.txt";
export const MAX_ALLEGATO = 10 * 1024 * 1024;

function errore(e: { code?: string; message: string }) {
  if (e.code === "23505") return "Esiste già un cliente con questa P.IVA.";
  return e.message;
}

export async function apriAllegato(path: string) {
  const { data: d, error } = await createClient().storage.from("allegati").createSignedUrl(path, 120);
  if (error || !d) return alert("Allegato non disponibile.");
  window.open(d.signedUrl, "_blank", "noopener");
}

export default function SchedaCliente({ cliente: c, referenti, modifiche, attivita, richieste, gestisce, chiudi }: Props) {
  const router = useRouter();
  const [modo, setModo] = useState<"vedi" | "modifica" | "cessa">("vedi");
  const [f, setF] = useState(() => ({
    ...Object.fromEntries([...CAMPI.map((x) => [x.k, String(c[x.k] ?? "")]), ["note", c.note ?? ""]]),
    stato_riserva: c.stato_riserva, ambito: c.ambito ?? "",
  }) as Record<string, string>);
  const [cessa, setCessa] = useState({ data: oggiIso(), motivo: "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const sb = createClient();
  const oggi = oggiIso();
  const scaduta = c.riservata_fino < oggi;
  const gg = giorniA(c.riservata_fino);
  const pubblicato = new Date(c.pubblicato_at).getTime();

  function salva(e: React.FormEvent) {
    e.preventDefault();
    if (!f.ragione_sociale.trim()) return setMsg({ ok: false, t: "La ragione sociale è obbligatoria." });
    start(async () => {
      const dati = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
      dati.stato_riserva = f.stato_riserva;
      const { error } = await sb.from("clienti").update(dati).eq("id", c.id);
      if (error) return setMsg({ ok: false, t: errore(error) });
      await sb.rpc("registra_attivita", { p_azione: `ha modificato la scheda di ${dati.ragione_sociale}` });
      setModo("vedi");
      setMsg({ ok: true, t: "Salvato." });
      router.refresh();
    });
  }

  function confermaCessa(e: React.FormEvent) {
    e.preventDefault();
    if (!cessa.motivo.trim()) return setMsg({ ok: false, t: "Indica il motivo." });
    start(async () => {
      const { error } = await sb.rpc("cessa_cliente", { p_cliente: c.id, p_data: cessa.data || null, p_motivo: cessa.motivo.trim() });
      if (error) return setMsg({ ok: false, t: error.message });
      setModo("vedi");
      setMsg(null);
      router.refresh();
    });
  }

  function ripubblica() {
    if (!confirm(`Ripubblicare ${c.ragione_sociale} tra i direzionali? La riserva vincola gli incaricati da adesso.`)) return;
    start(async () => {
      const { error } = await sb.rpc("riattiva_cliente", { p_cliente: c.id });
      if (error) return setMsg({ ok: false, t: error.message });
      router.refresh();
    });
  }

  const indirizzo = [c.indirizzo, [c.cap, c.comune].filter(Boolean).join(" ") + (c.provincia ? ` (${c.provincia})` : ""), c.regione].filter((x) => x && x.trim()).join(", ");

  return (
    <section className="card p-5 flex flex-col gap-1">
      <div className="flex justify-between items-start gap-2">
        <div>
          {!c.attivo
            ? <span className="tag tag-warn">Tolta dall&apos;elenco dal {giorno(c.cessato_il)}</span>
            : scaduta
              ? <span className="tag tag-warn">Riserva scaduta il {giorno(c.riservata_fino)}</span>
              : <span className={`tag ${c.stato_riserva === "trattativa" ? "tag-warn" : "tag-blue"}`}>{STATO_RISERVA_LABEL[c.stato_riserva]} · riservata fino al {giorno(c.riservata_fino)}</span>}
          <h2 className="text-xl font-semibold mt-2 mb-3">{c.ragione_sociale}</h2>
        </div>
        <div className="flex gap-1.5">
          {gestisce && modo === "vedi" && <button className="btn btn-sm" onClick={() => { setMsg(null); setModo("modifica"); }}>Modifica</button>}
          <Link href={chiudi} className="btn btn-sm" aria-label="Chiudi la scheda" scroll={false}>✕</Link>
        </div>
      </div>

      {!c.attivo && <div className="avviso avviso-warn mb-3 text-sm">Motivo: {c.cessato_motivo ?? "—"}. Non compare agli incaricati.</div>}
      {c.attivo && scaduta && <div className="avviso avviso-warn mb-3 text-sm">Nessuna attività documentata negli ultimi {MESI_RISERVA} mesi: gli incaricati non la vedono più. Aggiungi un&apos;attività per rinnovarla, oppure toglila dall&apos;elenco.</div>}
      {c.attivo && !scaduta && gg <= 30 && <div className="avviso avviso-warn mb-3 text-sm">La riserva scade tra {gg} giorni. Con una nuova attività documentata si rinnova per {MESI_RISERVA} mesi.</div>}

      {modo === "modifica" ? (
        <form onSubmit={salva} autoComplete="off" className="grid grid-cols-2 gap-3">
          {CAMPI.map((x) => (
            <div key={x.k} className={x.largo ? "col-span-2" : ""}>
              <label className="label" htmlFor={`e-${x.k}`}>{x.label}</label>
              <input id={`e-${x.k}`} type={x.tipo ?? "text"} value={f[x.k]} required={x.k === "ragione_sociale"} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} />
            </div>
          ))}
          <div>
            <label className="label" htmlFor="e-stato">Stato</label>
            <select id="e-stato" value={f.stato_riserva} onChange={(e) => setF({ ...f, stato_riserva: e.target.value as StatoRiserva })}>
              {(Object.keys(STATO_RISERVA_LABEL) as StatoRiserva[]).map((k) => <option key={k} value={k}>{STATO_RISERVA_LABEL[k]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="e-amb">Ambito</label>
            <select id="e-amb" value={f.ambito} onChange={(e) => setF({ ...f, ambito: e.target.value })}>
              <option value="">—</option>
              {(Object.keys(AMBITO_LABEL) as Ambito[]).map((k) => <option key={k} value={k}>{AMBITO_LABEL[k]}</option>)}
            </select>
          </div>
          <div className="col-span-2"><label className="label" htmlFor="e-note">Note interne</label><textarea id="e-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          <p className="col-span-2 text-xs text-text-secondary">La data di pubblicazione non si può modificare. La scadenza si sposta solo aggiungendo un&apos;attività documentata.</p>
          {msg && !msg.ok && <div className="avviso avviso-err col-span-2">{msg.t}</div>}
          <div className="col-span-2 flex gap-2">
            <button className="btn btn-primary" disabled={pending}>Salva</button>
            <button type="button" className="btn" onClick={() => { setModo("vedi"); setMsg(null); }}>Annulla</button>
          </div>
        </form>
      ) : (
        <>
          <Voce k="Pubblicata nell'elenco" v={`${dataOra(c.pubblicato_at)} · non modificabile`} />
          {c.ambito && <Voce k="Ambito" v={AMBITO_LABEL[c.ambito]} />}
          <AttivitaDocumentate clienteId={c.id} nomeCliente={c.ragione_sociale} attivita={attivita} trattativa={c.stato_riserva === "trattativa"} gestisce={gestisce && c.attivo} />
          <div className="mb-3">
            <div className="k">Richieste e segnalazioni degli incaricati</div>
            {richieste.length === 0 ? <div className="text-sm mt-0.5">Nessuna</div> : (
              <ul className="text-sm mt-1 flex flex-col gap-1">
                {richieste.map((r) => (
                  <li key={r.id}>
                    <strong className="font-medium">{r.autore}</strong> · {dataOra(r.created_at)} · {STATO_SEGNALAZIONE_LABEL[r.stato]}{" "}
                    {new Date(r.created_at).getTime() < pubblicato
                      ? <span className="tag tag-warn">prima della pubblicazione: trattativa salva</span>
                      : <span className="tag">dopo la pubblicazione</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Voce k="P.IVA" v={c.piva} />
          <Voce k="Indirizzo" v={indirizzo} />
          <Voce k="Telefono · Mail" v={[c.telefono, c.email].filter(Boolean).join(" · ")} />
          {c.sito && <Voce k="Sito" v={c.sito} />}
          {gestisce && <Voce k="Dominio web (esclusioni mail)" v={c.dominio ?? "— manca: senza dominio Smartlead può non escluderla"} />}
          <Referenti clienteId={c.id} referenti={referenti} gestisce={gestisce} />
          {c.note && <Voce k="Note interne" v={c.note} pre />}
          {msg && <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"} text-sm`}>{msg.t}</div>}
        </>
      )}

      <div className="border-t border-surface-muted pt-3 mt-2">
        <div className="k mb-1.5">Cronologia</div>
        <ul className="list-disc pl-5 text-sm text-text-secondary flex flex-col gap-1">
          {modifiche.map((m, i) => (
            <li key={i}>
              {data(m.created_at)} · {descrivi(m)}
              {(m.utente?.nome || m.fonte !== "manuale") && <span> ({[m.fonte !== "manuale" ? m.fonte : "", m.utente?.nome].filter(Boolean).join(", ")})</span>}
            </li>
          ))}
          <li>{dataOra(c.created_at)} · inserito nel CRM{c.autore?.nome ? ` (${c.autore.nome})` : ""}</li>
        </ul>
      </div>

      {gestisce && modo !== "modifica" && (c.attivo ? (
        modo === "cessa" ? (
          <form onSubmit={confermaCessa} className="mt-3 flex flex-col gap-3 border border-[#f1c4bf] rounded-lg p-4">
            <div className="font-semibold text-sm">Togli dall&apos;elenco direzionale</div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="c-data">Dal</label><input id="c-data" type="date" value={cessa.data} max={oggi} onChange={(e) => setCessa({ ...cessa, data: e.target.value })} /></div>
              <div className="col-span-2"><label className="label" htmlFor="c-motivo">Motivo</label><input id="c-motivo" required value={cessa.motivo} onChange={(e) => setCessa({ ...cessa, motivo: e.target.value })} placeholder="es. trattativa chiusa senza esito, nessuna attività" /></div>
            </div>
            {msg && !msg.ok && <div className="avviso avviso-err text-sm">{msg.t}</div>}
            <div className="flex gap-2">
              <button className="btn btn-danger" disabled={pending}>Conferma</button>
              <button type="button" className="btn" onClick={() => { setModo("vedi"); setMsg(null); }}>Annulla</button>
            </div>
          </form>
        ) : (
          <div className="mt-3 flex flex-col gap-1">
            <button className="btn btn-danger self-start" onClick={() => { setMsg(null); setModo("cessa"); }}>Togli dall&apos;elenco…</button>
            <span className="text-xs text-text-secondary">L&apos;azienda torna libera per gli incaricati; scheda, attività e cronologia restano.</span>
          </div>
        )
      ) : (
        <button className="btn self-start mt-3" onClick={ripubblica} disabled={pending}>Ripubblica tra i direzionali</button>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------------
function AttivitaDocumentate({ clienteId, nomeCliente, attivita, trattativa, gestisce }: { clienteId: string; nomeCliente: string; attivita: Attivita[]; trattativa: boolean; gestisce: boolean }) {
  const router = useRouter();
  const [aperto, setAperto] = useState<false | "attivita" | "cliente">(false);
  const [f, setF] = useState({ data: oggiIso(), descrizione: "" });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function salva(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (f.descrizione.trim().length < 3) return setErr("Descrivi l'attività (es. offerta inviata a…, incontro con…).");
    if (file && file.size > MAX_ALLEGATO) return setErr("L'allegato supera i 10 MB.");
    start(async () => {
      const sb = createClient();
      let file_path: string | null = null;
      if (file) {
        file_path = `attivita/${clienteId}/${crypto.randomUUID()}/${nomeFile(file.name)}`;
        const { error } = await sb.storage.from("allegati").upload(file_path, file, { upsert: false });
        if (error) return setErr(`Allegato non caricato: ${error.message}`);
      }
      const { error } = await sb.from("attivita_clienti").insert({ cliente_id: clienteId, data: f.data, descrizione: f.descrizione.trim(), file_path, file_nome: file?.name ?? null });
      if (error) return setErr(error.message);
      if (aperto === "cliente") {
        const { error: e2 } = await sb.from("clienti").update({ stato_riserva: "cliente" }).eq("id", clienteId);
        if (e2) return setErr(e2.message);
      }
      await sb.rpc("registra_attivita", { p_azione: `ha aggiunto un'attività a ${nomeCliente}${aperto === "cliente" ? " (diventa cliente)" : ""}: ${f.descrizione.trim().slice(0, 120)}` });
      setAperto(false);
      setF({ data: oggiIso(), descrizione: "" });
      setFile(null);
      router.refresh();
    });
  }

  return (
    <div className="mb-3">
      <div className="k">Attività documentate</div>
      {attivita.length === 0 ? <div className="text-sm mt-0.5">—</div> : (
        <ul className="text-sm mt-1 flex flex-col gap-1">
          {attivita.map((a) => (
            <li key={a.id}>
              <strong className="font-medium">{giorno(a.data)}</strong> · {a.descrizione}
              {a.file_path && <> · <button type="button" className="text-accent-text underline" onClick={() => apriAllegato(a.file_path!)}>{a.file_nome ?? "allegato"}</button></>}
              {a.autore?.nome && <span className="text-text-secondary"> ({a.autore.nome})</span>}
            </li>
          ))}
        </ul>
      )}
      {gestisce && !aperto && (
        <div className="flex flex-wrap gap-2 mt-2">
          <button className="btn btn-sm" onClick={() => { setErr(null); setAperto("attivita"); }}>+ Attività (rinnova {MESI_RISERVA} mesi)</button>
          {trattativa && <button className="btn btn-sm" onClick={() => { setErr(null); setF({ ...f, descrizione: "Contratto / evento confermato" }); setAperto("cliente"); }}>Diventa cliente</button>}
        </div>
      )}
      {aperto && (
        <form onSubmit={salva} className="grid grid-cols-2 gap-2 mt-2 p-3 bg-surface-muted rounded-lg">
          <div><label className="label" htmlFor="a-data">Data dell&apos;attività</label><input id="a-data" type="date" required max={oggiIso()} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></div>
          <div className="text-xs text-text-secondary self-end pb-2">Riservata fino al {giorno(piuMesi(f.data || oggiIso(), MESI_RISERVA))}</div>
          <div className="col-span-2"><label className="label" htmlFor="a-desc">Cosa è successo</label><input id="a-desc" required value={f.descrizione} onChange={(e) => setF({ ...f, descrizione: e.target.value })} placeholder="es. offerta inviata a [referente], incontro con l'HR" /></div>
          <div className="col-span-2"><label className="label" htmlFor="a-file">Documento (facoltativo, max 10 MB)</label><input id="a-file" type="file" accept={TIPI_ALLEGATO} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          {err && <div className="avviso avviso-err col-span-2 text-sm">{err}</div>}
          <p className="col-span-2 text-xs text-text-secondary">Le attività non si possono modificare né cancellare: restano come prova.</p>
          <div className="col-span-2 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pending}>{aperto === "cliente" ? "Salva e segna come cliente" : "Salva attività"}</button>
            <button type="button" className="btn btn-sm" onClick={() => setAperto(false)}>Annulla</button>
          </div>
        </form>
      )}
    </div>
  );
}

function Voce({ k, v, pre }: { k: string; v: string | null | undefined; pre?: boolean }) {
  return (
    <>
      <div className="k">{k}</div>
      <div className={`text-sm mt-0.5 mb-3 ${pre ? "whitespace-pre-line" : ""}`}>{v && v.trim() ? v : "—"}</div>
    </>
  );
}

function descrivi(m: Modifica) {
  const nome = CAMPO_LABEL[m.campo] ?? m.campo;
  if (m.campo === "attivo") return m.valore_nuovo === "true" ? "ripubblicata tra i direzionali" : "tolta dall'elenco";
  if (m.campo === "pubblicato_at") return "nuova data di pubblicazione";
  if (m.campo === "ultima_attivita") return m.valore_nuovo ? `ultima attività: ${giorno(m.valore_nuovo)} (riservata fino al ${giorno(piuMesi(m.valore_nuovo, MESI_RISERVA))})` : "ultima attività";
  if (m.campo === "stato_riserva") return `stato: ${STATO_RISERVA_LABEL[m.valore_nuovo as StatoRiserva] ?? m.valore_nuovo}`;
  if (m.campo === "ambito") return m.valore_nuovo ? `ambito: ${AMBITO_LABEL[m.valore_nuovo as Ambito] ?? m.valore_nuovo}` : "ambito tolto";
  if (m.campo === "cessato_il" || m.campo === "cessato_motivo") return m.valore_nuovo ? `${nome}: ${m.campo === "cessato_il" ? giorno(m.valore_nuovo) : m.valore_nuovo}` : `${nome} tolto`;
  if (!m.valore_vecchio) return `${nome} aggiunto`;
  if (!m.valore_nuovo) return `${nome} cancellato`;
  return `${nome} modificato`;
}

// ---------------------------------------------------------------------------
const VUOTO = { nome: "", ruolo: "", telefono: "", email: "" };

function Referenti({ clienteId, referenti, gestisce }: { clienteId: string; referenti: Referente[]; gestisce: boolean }) {
  const router = useRouter();
  const [inModifica, setInModifica] = useState<string | null>(null);
  const [f, setF] = useState(VUOTO);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function apri(r?: Referente) {
    setErr(null);
    setInModifica(r ? r.id : "nuovo");
    setF(r ? { nome: r.nome, ruolo: r.ruolo ?? "", telefono: r.telefono ?? "", email: r.email ?? "" } : VUOTO);
  }
  function salva(e: React.FormEvent) {
    e.preventDefault();
    if (!f.nome.trim()) return setErr("Il nome è obbligatorio.");
    start(async () => {
      const sb = createClient();
      const dati = { nome: f.nome.trim(), ruolo: f.ruolo.trim() || null, telefono: f.telefono.trim() || null, email: f.email.trim() || null };
      const { error } = inModifica === "nuovo"
        ? await sb.from("referenti_clienti").insert({ ...dati, cliente_id: clienteId })
        : await sb.from("referenti_clienti").update(dati).eq("id", inModifica!);
      if (error) return setErr(error.message);
      setInModifica(null);
      router.refresh();
    });
  }
  function elimina(r: Referente) {
    if (!confirm(`Togliere ${r.nome} dai referenti?`)) return;
    start(async () => {
      const { error } = await createClient().from("referenti_clienti").delete().eq("id", r.id);
      if (error) return setErr(error.message);
      router.refresh();
    });
  }

  return (
    <div className="mb-3">
      <div className="k">Referenti</div>
      <div className="flex flex-col gap-1.5 mt-1">
        {referenti.length === 0 && <div className="text-sm">—</div>}
        {referenti.map((r) => (
          <div key={r.id} className="text-sm flex justify-between gap-2 items-start">
            <span>
              <strong className="font-medium">{r.nome}</strong>{r.ruolo ? ` · ${r.ruolo}` : ""}
              {(r.telefono || r.email) && <span className="block text-text-secondary">{[r.telefono, r.email].filter(Boolean).join(" · ")}</span>}
            </span>
            {gestisce && (
              <span className="flex gap-1 shrink-0">
                <button className="btn btn-sm" onClick={() => apri(r)}>Modifica</button>
                <button className="btn btn-sm btn-danger" onClick={() => elimina(r)} disabled={pending} aria-label={`Togli ${r.nome}`}>✕</button>
              </span>
            )}
          </div>
        ))}
      </div>
      {gestisce && !inModifica && <button className="btn btn-sm mt-2" onClick={() => apri()}>+ Referente</button>}
      {inModifica && (
        <form onSubmit={salva} autoComplete="off" className="grid grid-cols-2 gap-2 mt-2 p-3 bg-surface-muted rounded-lg">
          <div><label className="label" htmlFor="r-nome">Nome</label><input id="r-nome" required value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
          <div><label className="label" htmlFor="r-ruolo">Ruolo</label><input id="r-ruolo" value={f.ruolo} onChange={(e) => setF({ ...f, ruolo: e.target.value })} placeholder="es. HR, Titolare" /></div>
          <div><label className="label" htmlFor="r-tel">Telefono</label><input id="r-tel" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} /></div>
          <div><label className="label" htmlFor="r-mail">Mail</label><input id="r-mail" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          {err && <div className="avviso avviso-err col-span-2 text-sm">{err}</div>}
          <div className="col-span-2 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pending}>Salva referente</button>
            <button type="button" className="btn btn-sm" onClick={() => setInModifica(null)}>Annulla</button>
          </div>
        </form>
      )}
    </div>
  );
}
