"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RUOLI_CAMPO, RUOLO_COSA_FA, RUOLO_LABEL, type Ruolo } from "@/lib/types";
import { oggiIso } from "@/lib/format";
import { creaUtente } from "./azioni";
import { passwordCasuale, passwordValida, REGOLA_PASSWORD } from "@/lib/password";


export default function NuovoUtente() {
  const router = useRouter();
  const [aperto, setAperto] = useState(false);
  const [f, setF] = useState({ email: "", nome: "", ruolo: "agente" as Ruolo, password: "", addendum: "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();

  if (!aperto) {
    return <button className="btn btn-primary self-start" onClick={() => { setAperto(true); setF({ ...f, password: passwordCasuale() }); }}>+ Nuovo utente</button>;
  }

  function crea(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!passwordValida(f.password)) return setMsg({ ok: false, t: REGOLA_PASSWORD });
    start(async () => {
      const r = await creaUtente(f);
      if (!r.ok) return setMsg({ ok: false, t: r.errore });
      setMsg({ ok: true, t: `Utente creato: ${f.email}. Password da comunicare a voce: ${f.password}` });
      setF({ email: "", nome: "", ruolo: "agente", password: passwordCasuale(), addendum: "" });
      router.push(`/controllo?u=${r.id}`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={crea} autoComplete="off" className="card p-5 flex flex-col gap-3">
      <h2 className="font-semibold">Nuovo utente</h2>
      <div><label className="label" htmlFor="n-nome">Nome</label><input id="n-nome" required value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
      <div><label className="label" htmlFor="n-email">Email</label><input id="n-email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
      <div>
        <label className="label" htmlFor="n-ruolo">Ruolo</label>
        <select id="n-ruolo" value={f.ruolo} onChange={(e) => setF({ ...f, ruolo: e.target.value as Ruolo })}>
          {(Object.keys(RUOLO_LABEL) as Ruolo[]).map((r) => <option key={r} value={r}>{RUOLO_LABEL[r]} · {RUOLO_COSA_FA[r].toLowerCase()}</option>)}
        </select>
      </div>
      {RUOLI_CAMPO.includes(f.ruolo) && (
        <div>
          <label className="label" htmlFor="n-add">Addendum firmato il</label>
          <input id="n-add" type="date" required max={oggiIso()} value={f.addendum} onChange={(e) => setF({ ...f, addendum: e.target.value })} />
          <p className="text-xs text-text-secondary mt-1">Obbligatorio: senza addendum firmato l&apos;account non si può creare né attivare.</p>
        </div>
      )}
      <div>
        <label className="label" htmlFor="n-pw">Password temporanea</label>
        <div className="flex gap-2">
          <input id="n-pw" type="text" autoComplete="off" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} className="font-mono" />
          <button type="button" className="btn" onClick={() => setF({ ...f, password: passwordCasuale() })}>Rigenera</button>
        </div>
        <p className="text-xs text-text-secondary mt-1">{REGOLA_PASSWORD} La gestisci tu: l&apos;utente non può cambiarla.</p>
      </div>
      {msg && <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"}`}>{msg.t}</div>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={pending}>Crea utente</button>
        <button type="button" className="btn" onClick={() => { setAperto(false); setMsg(null); }}>Chiudi</button>
      </div>
    </form>
  );
}
