"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { normPiva, oggiIso } from "@/lib/format";
import type { Segnalazione } from "@/lib/types";

const REGIONI = ["Abruzzo", "Basilicata", "Calabria", "Campania", "Emilia-Romagna", "Friuli Venezia Giulia", "Lazio", "Liguria", "Lombardia", "Marche", "Molise", "Piemonte", "Puglia", "Sardegna", "Sicilia", "Toscana", "Trentino-Alto Adige", "Umbria", "Valle d'Aosta", "Veneto"];

const vuoto = () => ({
  ragione_sociale: "", piva: "", diretto_dal: oggiIso(), indirizzo: "", comune: "", provincia: "", regione: "", cap: "",
  telefono: "", email: "", referente_nome: "", referente_ruolo: "", note: "",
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
  };
}

export default function NuovoCliente({ da = null }: { da?: Segnalazione | null }) {
  const router = useRouter();
  const [f, setF] = useState(() => daSegnalazione(da));
  const [doppione, setDoppione] = useState<{ id: string; ragione_sociale: string; attivo: boolean } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string; id?: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof ReturnType<typeof vuoto>) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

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
    if (doppione) return setMsg({ ok: false, t: "Esiste già un cliente con questa P.IVA." });
    start(async () => {
      const sb = createClient();
      const t = (v: string) => v.trim() || null;
      const { data: u } = await sb.auth.getUser();
      const { data, error } = await sb.from("clienti").insert({
        ragione_sociale: f.ragione_sociale.trim(), piva: t(f.piva), diretto_dal: f.diretto_dal || oggiIso(),
        indirizzo: t(f.indirizzo), comune: t(f.comune), provincia: t(f.provincia)?.toUpperCase() ?? null, regione: t(f.regione), cap: t(f.cap),
        telefono: t(f.telefono), email: t(f.email), note: t(f.note), created_by: u.user?.id ?? null,
      }).select("id").single();
      if (error) return setMsg({ ok: false, t: error.code === "23505" ? "Esiste già un cliente con questa P.IVA." : error.message });
      if (f.referente_nome.trim()) {
        await sb.from("referenti_clienti").insert({ cliente_id: data.id, nome: f.referente_nome.trim(), ruolo: t(f.referente_ruolo) });
      }
      await sb.rpc("registra_attivita", { p_azione: `ha aggiunto ${f.ragione_sociale.trim()}${da ? " (da segnalazione)" : ""}` });
      if (da) await sb.rpc("aggiorna_segnalazione", { p_id: da.id, p_stato: "chiusa", p_risposta: "Inserita tra i clienti direzionali", p_cliente: data.id });
      setMsg({ ok: true, t: `${f.ragione_sociale.trim()} aggiunto.`, id: data.id });
      setF(vuoto());
      setDoppione(null);
      router.refresh();
    });
  }

  return (
    <form onSubmit={salva} autoComplete="off" className="card p-5 flex flex-col gap-3.5">
      <h2 className="font-semibold text-lg">Un cliente alla volta</h2>
      <div><label className="label" htmlFor="n-rs">Ragione sociale</label><input id="n-rs" required value={f.ragione_sociale} onChange={set("ragione_sociale")} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="n-piva">P.IVA</label><input id="n-piva" inputMode="numeric" value={f.piva} onChange={(e) => { set("piva")(e); setDoppione(null); }} onBlur={controllaPiva} /></div>
        <div><label className="label" htmlFor="n-dal">Cliente dal</label><input id="n-dal" type="date" required value={f.diretto_dal} onChange={set("diretto_dal")} /></div>
      </div>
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
      <div><label className="label" htmlFor="n-note">Note</label><textarea id="n-note" value={f.note} onChange={set("note")} /></div>
      {msg && (
        <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"} text-sm`}>
          {msg.t} {msg.id && <Link href={`/clienti?c=${msg.id}`}>Apri la scheda</Link>}
        </div>
      )}
      <button className="btn btn-primary self-start" disabled={pending || !!doppione}>Salva cliente</button>
    </form>
  );
}
