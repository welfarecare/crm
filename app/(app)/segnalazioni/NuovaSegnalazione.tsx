"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { TIPO_SEGNALAZIONE_LABEL, type TipoSegnalazione } from "@/lib/types";

const vuoto = { azienda: "", comune: "", dipendenti: "", referente: "", contatto: "", evento: "", periodo: "", testo: "" };

export default function NuovaSegnalazione() {
  const router = useRouter();
  const [tipo, setTipo] = useState<TipoSegnalazione>("trattativa");
  const [f, setF] = useState(vuoto);
  const [gia, setGia] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof vuoto) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function controlla() {
    const t = f.azienda.trim();
    if (t.length < 3 || tipo !== "trattativa") return setGia(null);
    const { data } = await createClient().rpc("elenco_clienti_diretti", { p_testo: t, p_comune: null });
    const r = (data ?? []) as { ragione_sociale: string; comune: string | null }[];
    setGia(r.length ? r.slice(0, 3).map((x) => `${x.ragione_sociale}${x.comune ? ` (${x.comune})` : ""}`).join(", ") : null);
  }

  function invia(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    start(async () => {
      const { error } = await createClient().rpc("invia_segnalazione", { p: { tipo, ...f } });
      if (error) return setMsg({ ok: false, t: error.message });
      setMsg({ ok: true, t: "Segnalazione inviata alla direzione." });
      setF(vuoto);
      setGia(null);
      router.refresh();
    });
  }

  const azienda = tipo !== "altro";
  return (
    <form onSubmit={invia} autoComplete="off" className="card p-5 flex flex-col gap-3.5">
      <h2 className="font-semibold text-lg">Nuova segnalazione</h2>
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
            <div><label className="label" htmlFor="s-az">Azienda</label><input id="s-az" required value={f.azienda} onChange={set("azienda")} onBlur={controlla} /></div>
            <div><label className="label" htmlFor="s-com">Comune</label><input id="s-com" value={f.comune} onChange={set("comune")} /></div>
          </div>
          {gia && <div className="avviso avviso-warn text-sm">Risulta già cliente eventi aziendali: <strong>{gia}</strong>. Se è la stessa azienda è seguita dalla direzione; puoi comunque segnalare una novità come &quot;Informazione su un&apos;azienda&quot;.</div>}
        </>
      )}

      {tipo === "trattativa" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="s-ref">Referente</label><input id="s-ref" value={f.referente} onChange={set("referente")} placeholder="Nome · ruolo" /></div>
            <div><label className="label" htmlFor="s-con">Telefono o mail</label><input id="s-con" value={f.contatto} onChange={set("contatto")} /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="label" htmlFor="s-dip">Dipendenti</label><input id="s-dip" inputMode="numeric" value={f.dipendenti} onChange={(e) => setF({ ...f, dipendenti: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="circa" /></div>
            <div><label className="label" htmlFor="s-ev">Evento richiesto</label><input id="s-ev" value={f.evento} onChange={set("evento")} placeholder="es. prevenzione" /></div>
            <div><label className="label" htmlFor="s-per">Periodo</label><input id="s-per" value={f.periodo} onChange={set("periodo")} placeholder="es. primavera" /></div>
          </div>
          <p className="text-xs text-text-secondary -mt-1">Passa telefono e mail del referente solo se ti ha dato il consenso a essere ricontattato da WelfareCare.</p>
        </>
      )}

      <div>
        <label className="label" htmlFor="s-t">{tipo === "trattativa" ? "Dettagli della trattativa" : tipo === "informazione" ? "Cosa vuoi segnalare" : "Messaggio"}</label>
        <textarea id="s-t" required className="!min-h-32" value={f.testo} onChange={set("testo")}
          placeholder={tipo === "trattativa" ? "Cosa vi siete detti, servizi che interessano, budget, sedi, richieste particolari, prossimi passi…" : ""} />
      </div>
      {msg && <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"} text-sm`}>{msg.t}</div>}
      <button className="btn btn-primary self-start" disabled={pending}>Invia segnalazione</button>
    </form>
  );
}
