"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { TIPO_SEGNALAZIONE_LABEL, type TipoSegnalazione } from "@/lib/types";
import { nomeFile, oggiIso } from "@/lib/format";
import { MAX_ALLEGATO, TIPI_ALLEGATO } from "../clienti/SchedaCliente";

const vuoto = { azienda: "", comune: "", dipendenti: "", referente: "", contatto: "", evento: "", periodo: "", testo: "", data_contatto: "" };

export default function NuovaSegnalazione() {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoSegnalazione>("trattativa");
  const [f, setF] = useState(vuoto);
  const [gia, setGia] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof vuoto) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function controlla() {
    const t = f.azienda.trim();
    if (t.length < 3 || tipo === "altro") return setGia(null);
    const { data } = await createClient().rpc("elenco_clienti_diretti", { p_testo: t, p_comune: null, p_regione: null });
    const r = (data ?? []) as { ragione_sociale: string; comune: string | null }[];
    setGia(r.length ? r.slice(0, 3).map((x) => `${x.ragione_sociale}${x.comune ? ` (${x.comune})` : ""}`).join(", ") : null);
  }

  function invia(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (file && file.size > MAX_ALLEGATO) return setMsg({ ok: false, t: "L'allegato supera i 10 MB." });
    start(async () => {
      const sb = createClient();
      let file_path: string | null = null;
      if (file) {
        const { data: u } = await sb.auth.getUser();
        file_path = `segnalazioni/${u.user?.id}/${crypto.randomUUID()}/${nomeFile(file.name)}`;
        const { error: eUp } = await sb.storage.from("allegati").upload(file_path, file, { upsert: false });
        if (eUp) return setMsg({ ok: false, t: `Allegato non caricato: ${eUp.message}` });
      }
      const { error } = await sb.rpc("invia_segnalazione", { p: { tipo, ...f, file_path, file_nome: file?.name ?? null } });
      if (error) return setMsg({ ok: false, t: error.message });
      setMsg({ ok: true, t: tipo === "trattativa" ? "Richiesta inviata alla direzione: data e ora sono registrate." : "Segnalazione inviata alla direzione." });
      setF(vuoto);
      setFile(null);
      setInputKey((k) => k + 1);
      setGia(null);
      router.refresh();
    });
  }

  const azienda = tipo !== "altro";
  return (
    <form onSubmit={invia} autoComplete="off" className="card p-5 flex flex-col gap-3.5">
      <h2 className="font-semibold text-lg">Nuova richiesta o segnalazione</h2>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="label">Di cosa si tratta</legend>
        {(Object.keys(TIPO_SEGNALAZIONE_LABEL) as TipoSegnalazione[]).map((k) => (
          <label key={k} className="flex gap-2 items-center text-sm">
            <input type="radio" name="tipo" checked={tipo === k} onChange={() => { setTipo(k); setGia(null); setMsg(null); }} />
            {TIPO_SEGNALAZIONE_LABEL[k]}
          </label>
        ))}
      </fieldset>

      {azienda && (
        <>
          <div className="grid grid-cols-[2fr_1fr] gap-3">
            <div><label className="label" htmlFor="s-az">Azienda *</label><input id="s-az" required value={f.azienda} onChange={set("azienda")} onBlur={controlla} /></div>
            <div><label className="label" htmlFor="s-com">Sede / comune{tipo === "trattativa" ? " *" : ""}</label><input id="s-com" required={tipo === "trattativa"} value={f.comune} onChange={set("comune")} /></div>
          </div>
          {gia && <div className="avviso avviso-warn text-sm">Risulta già <strong>gestita dalla direzione</strong>: {gia}. Se è la stessa azienda non contattarla. Puoi comunque inviare la segnalazione: resterà registrata.</div>}
        </>
      )}

      {tipo === "trattativa" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="s-ref">Referente in azienda *</label><input id="s-ref" required value={f.referente} onChange={set("referente")} placeholder="Nome · ruolo" /></div>
            <div><label className="label" htmlFor="s-con">Telefono o mail *</label><input id="s-con" required value={f.contatto} onChange={set("contatto")} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="s-dc">Data del primo contatto *</label><input id="s-dc" type="date" required max={oggiIso()} value={f.data_contatto} onChange={set("data_contatto")} /></div>
            <div><label className="label" htmlFor="s-dip">Dipendenti *</label><input id="s-dip" required inputMode="numeric" value={f.dipendenti} onChange={(e) => setF({ ...f, dipendenti: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="circa" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="s-ev">Evento richiesto *</label><input id="s-ev" required value={f.evento} onChange={set("evento")} placeholder="es. mappatura nei" /></div>
            <div><label className="label" htmlFor="s-per">Periodo *</label><input id="s-per" required value={f.periodo} onChange={set("periodo")} placeholder="es. marzo 2027" /></div>
          </div>
          <p className="text-xs text-text-secondary -mt-1">Passa telefono e mail del referente solo se ti ha dato il consenso a essere ricontattato da WelfareCare.</p>
        </>
      )}

      <div>
        <label className="label" htmlFor="s-t">{tipo === "trattativa" ? "Esigenze del cliente *" : tipo === "informazione" ? "Cosa vuoi segnalare *" : "Messaggio *"}</label>
        <textarea id="s-t" required className="!min-h-32" value={f.testo} onChange={set("testo")}
          placeholder={tipo === "trattativa" ? "Cosa vi siete detti, servizi che interessano, sedi, numero di partecipanti, richieste particolari, prossimi passi…" : ""} />
      </div>
      <div><label className="label" htmlFor="s-file">Allegato (facoltativo: mail, richiesta del cliente, verbale · max 10 MB)</label><input key={inputKey} id="s-file" type="file" accept={TIPI_ALLEGATO} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
      {msg && <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"} text-sm`}>{msg.t}</div>}
      <button className="btn btn-primary self-start" disabled={pending}>{tipo === "trattativa" ? "Invia la richiesta alla direzione" : "Invia"}</button>
      <p className="text-xs text-text-secondary -mt-1">Data e ora di invio vengono registrate e non si possono modificare.</p>
    </form>
  );
}
