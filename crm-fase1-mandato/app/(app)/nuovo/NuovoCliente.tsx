"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { dataOra, giorno, nomeFile, normPiva, oggiIso, piuMesi } from "@/lib/format";
import { AMBITO_LABEL, MESI_RISERVA, STATO_RISERVA_LABEL, STATO_SEGNALAZIONE_LABEL, type Ambito, type RichiestaAzienda, type Segnalazione, type StatoRiserva } from "@/lib/types";
import { MAX_ALLEGATO, TIPI_ALLEGATO } from "../clienti/SchedaCliente";

const REGIONI = ["Abruzzo", "Basilicata", "Calabria", "Campania", "Emilia-Romagna", "Friuli Venezia Giulia", "Lazio", "Liguria", "Lombardia", "Marche", "Molise", "Piemonte", "Puglia", "Sardegna", "Sicilia", "Toscana", "Trentino-Alto Adige", "Umbria", "Valle d'Aosta", "Veneto"];

const vuoto = () => ({
  ragione_sociale: "", piva: "", indirizzo: "", comune: "", provincia: "", regione: "", cap: "",
  telefono: "", email: "", referente_nome: "", referente_ruolo: "", note: "",
  stato_riserva: "trattativa" as StatoRiserva, attivita: "", data_attivita: oggiIso(), ambito: "",
});

function daSegnalazione(s: Segnalazione | null) {
  const f = vuoto();
  if (!s) return f;
  const contatto = s.contatto ?? "";
  const ref = (s.referente ?? "").split(/\s*[·,\-]\s*/);
  return {
    ...f,
    ragione_sociale: s.azienda ?? "",
    comune: s.comune ?? "",
    email: contatto.match(/\S+@\S+\.\S+/)?.[0] ?? "",
    telefono: contatto.includes("@") ? "" : contatto,
    referente_nome: ref[0] ?? "",
    referente_ruolo: ref.slice(1).join(" ") ?? "",
    note: [s.evento && `Evento: ${s.evento}`, s.periodo && `Periodo: ${s.periodo}`, s.dipendenti != null && `Dipendenti: ~${s.dipendenti}`, s.testo].filter(Boolean).join("\n"),
    attivita: "Richiesta di preventivo ricevuta dall'incaricato",
  };
}

export default function NuovoCliente({ da = null }: { da?: Segnalazione | null }) {
  const router = useRouter();
  const [f, setF] = useState(() => daSegnalazione(da));
  const [doppione, setDoppione] = useState<{ id: string; ragione_sociale: string; attivo: boolean } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string; id?: string } | null>(null);
  const [richieste, setRichieste] = useState<RichiestaAzienda[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof ReturnType<typeof vuoto>) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function controllaRichieste() {
    const t = f.ragione_sociale.trim();
    if (t.length < 3) return setRichieste([]);
    const { data } = await createClient().rpc("richieste_per_azienda", { p_nome: t });
    setRichieste(((data ?? []) as RichiestaAzienda[]).filter((r) => !da || r.id !== da.id));
  }

  async function controllaPiva() {
    const p = normPiva(f.piva);
    if (!p) return setDoppione(null);
    const { data } = await createClient().from("clienti").select("id, ragione_sociale, attivo").eq("piva_norm", p).maybeSingle();
    setDoppione(data ?? null);
  }

  function salva(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!f.ragione_sociale.trim()) return setMsg({ ok: false, t: "La ragione sociale è obbligatoria." });
    if (f.attivita.trim().length < 3) return setMsg({ ok: false, t: "Indica l'attività che giustifica la riserva (offerta, incontro, contratto…)." });
    if (doppione) return setMsg({ ok: false, t: "Esiste già un cliente con questa P.IVA." });
    if (file && file.size > MAX_ALLEGATO) return setMsg({ ok: false, t: "L'allegato supera i 10 MB." });
    if (richieste.length && !confirm(`Ci sono ${richieste.length} richieste o segnalazioni di incaricati per un'azienda con questo nome. Le hai verificate? Pubblicare comunque?`)) return;
    start(async () => {
      const sb = createClient();
      const t = (v: string) => v.trim() || null;
      const { data: u } = await sb.auth.getUser();
      const { data, error } = await sb.from("clienti").insert({
        ragione_sociale: f.ragione_sociale.trim(), piva: t(f.piva), diretto_dal: f.data_attivita,
        indirizzo: t(f.indirizzo), comune: t(f.comune), provincia: t(f.provincia)?.toUpperCase() ?? null, regione: t(f.regione), cap: t(f.cap),
        telefono: t(f.telefono), email: t(f.email), note: t(f.note), created_by: u.user?.id ?? null,
        stato_riserva: f.stato_riserva, ultima_attivita: f.data_attivita, ambito: f.ambito || null,
      }).select("id").single();
      if (error) return setMsg({ ok: false, t: error.code === "23505" ? "Esiste già un cliente con questa P.IVA." : error.message });
      let file_path: string | null = null;
      if (file) {
        file_path = `attivita/${data.id}/${crypto.randomUUID()}/${nomeFile(file.name)}`;
        const { error: eUp } = await sb.storage.from("allegati").upload(file_path, file, { upsert: false });
        if (eUp) file_path = null;
      }
      await sb.from("attivita_clienti").insert({ cliente_id: data.id, data: f.data_attivita, descrizione: f.attivita.trim(), file_path, file_nome: file_path ? file?.name ?? null : null });
      if (f.referente_nome.trim()) {
        await sb.from("referenti_clienti").insert({ cliente_id: data.id, nome: f.referente_nome.trim(), ruolo: t(f.referente_ruolo) });
      }
      await sb.rpc("registra_attivita", { p_azione: `ha pubblicato ${f.ragione_sociale.trim()} tra i direzionali (${STATO_RISERVA_LABEL[f.stato_riserva].toLowerCase()})${da ? " da segnalazione" : ""}` });
      if (da) await sb.rpc("aggiorna_segnalazione", { p_id: da.id, p_stato: "in_carico", p_risposta: "Gestita dalla direzione", p_cliente: data.id });
      setMsg({ ok: true, t: `${f.ragione_sociale.trim()} pubblicato.${file && !file_path ? " L'allegato non è stato caricato: aggiungilo dalla scheda." : ""}`, id: data.id });
      setF(vuoto());
      setFile(null);
      setDoppione(null);
      setRichieste([]);
      router.refresh();
    });
  }

  return (
    <form onSubmit={salva} autoComplete="off" className="card p-5 flex flex-col gap-3.5">
      <h2 className="font-semibold text-lg">Nuovo direzionale</h2>
      <div><label className="label" htmlFor="n-rs">Ragione sociale</label><input id="n-rs" required value={f.ragione_sociale} onChange={set("ragione_sociale")} onBlur={controllaRichieste} /></div>
      {richieste.length > 0 && (
        <div className="avviso avviso-warn text-sm">
          <strong>Prima di pubblicare:</strong> ci sono richieste o segnalazioni di incaricati per un&apos;azienda con questo nome. Se sono precedenti e documentate, la loro trattativa resta salva.
          <ul className="mt-1 list-disc pl-5">
            {richieste.map((r) => <li key={r.id}>{r.autore} · {dataOra(r.created_at)} · {r.azienda} · {STATO_SEGNALAZIONE_LABEL[r.stato]}</li>)}
          </ul>
        </div>
      )}
      <div><label className="label" htmlFor="n-piva">P.IVA</label><input id="n-piva" inputMode="numeric" value={f.piva} onChange={(e) => { set("piva")(e); setDoppione(null); }} onBlur={controllaPiva} /></div>
      <fieldset className="flex flex-wrap gap-x-6 gap-y-1">
        <legend className="label">Stato</legend>
        {(Object.keys(STATO_RISERVA_LABEL) as StatoRiserva[]).map((k) => (
          <label key={k} className="flex gap-2 items-center text-sm"><input type="radio" name="stato" checked={f.stato_riserva === k} onChange={() => setF({ ...f, stato_riserva: k })} /> {STATO_RISERVA_LABEL[k]}</label>
        ))}
      </fieldset>
      <div className="grid grid-cols-[2fr_1fr] gap-3">
        <div><label className="label" htmlFor="n-att">Attività che giustifica la riserva</label><input id="n-att" required value={f.attivita} onChange={set("attivita")} placeholder={f.stato_riserva === "trattativa" ? "es. offerta inviata a [referente]" : "es. contratto evento aziendale"} /></div>
        <div><label className="label" htmlFor="n-dat">Data</label><input id="n-dat" type="date" required max={oggiIso()} value={f.data_attivita} onChange={set("data_attivita")} /></div>
      </div>
      <div><label className="label" htmlFor="n-file">Documento (facoltativo, max 10 MB)</label><input id="n-file" type="file" accept={TIPI_ALLEGATO} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      <div>
        <label className="label" htmlFor="n-amb">Ambito</label>
        <select id="n-amb" value={f.ambito} onChange={set("ambito")}>
          <option value="">—</option>
          {(Object.keys(AMBITO_LABEL) as Ambito[]).map((k) => <option key={k} value={k}>{AMBITO_LABEL[k]}</option>)}
        </select>
      </div>
      <div className="avviso avviso-ok text-sm">Riservata fino al <strong>{giorno(piuMesi(f.data_attivita || oggiIso(), MESI_RISERVA))}</strong> ({MESI_RISERVA} mesi dall&apos;attività). Pubblicando, vincola gli incaricati da adesso: data e ora restano registrate.</div>
      {doppione && (
        <div className="avviso avviso-warn text-sm">
          Esiste già {doppione.attivo ? "un cliente" : "un ex cliente"} con questa P.IVA: <Link href={`/clienti?stato=tutti&c=${doppione.id}`}>{doppione.ragione_sociale}</Link>
        </div>
      )}
      <div><label className="label" htmlFor="n-ind">Indirizzo</label><input id="n-ind" value={f.indirizzo} onChange={set("indirizzo")} /></div>
      <div className="grid grid-cols-[2fr_1fr_1fr] gap-3">
        <div><label className="label" htmlFor="n-com">Comune</label><input id="n-com" value={f.comune} onChange={set("comune")} /></div>
        <div><label className="label" htmlFor="n-prov">Provincia</label><input id="n-prov" maxLength={2} value={f.provincia} onChange={set("provincia")} placeholder="UD" /></div>
        <div><label className="label" htmlFor="n-cap">CAP</label><input id="n-cap" inputMode="numeric" maxLength={5} value={f.cap} onChange={set("cap")} /></div>
      </div>
      <div>
        <label className="label" htmlFor="n-reg">Regione</label>
        <input id="n-reg" list="regioni-it" value={f.regione} onChange={set("regione")} placeholder="es. Veneto" />
        <datalist id="regioni-it">{REGIONI.map((r) => <option key={r} value={r} />)}</datalist>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="n-tel">Telefono</label><input id="n-tel" value={f.telefono} onChange={set("telefono")} /></div>
        <div><label className="label" htmlFor="n-mail">Mail</label><input id="n-mail" type="email" value={f.email} onChange={set("email")} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="n-ref">Referente</label><input id="n-ref" value={f.referente_nome} onChange={set("referente_nome")} placeholder="Nome e cognome" /></div>
        <div><label className="label" htmlFor="n-refr">Ruolo del referente</label><input id="n-refr" value={f.referente_ruolo} onChange={set("referente_ruolo")} placeholder="es. HR, Titolare" /></div>
      </div>
      <div><label className="label" htmlFor="n-note">Note interne</label><textarea id="n-note" value={f.note} onChange={set("note")} /></div>
      {msg && (
        <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"} text-sm`}>
          {msg.t} {msg.id && <Link href={`/clienti?c=${msg.id}`}>Apri la scheda</Link>}
        </div>
      )}
      <button className="btn btn-primary self-start" disabled={pending || !!doppione}>Pubblica tra i direzionali</button>
    </form>
  );
}
