"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RUOLI_CAMPO, RUOLO_COSA_FA, RUOLO_LABEL, type Profilo, type Ruolo } from "@/lib/types";
import { oggiIso } from "@/lib/format";
import { passwordCasuale, passwordValida, REGOLA_PASSWORD } from "@/lib/password";
import { azzeraDoppiaVerifica, impostaAttivo, nuovaPassword, salvaUtente } from "./azioni";

export default function DettaglioUtente({ utente, sonoIo }: { utente: Profilo; sonoIo: boolean }) {
  const router = useRouter();
  const [nome, setNome] = useState(utente.nome);
  const [ruolo, setRuolo] = useState<Ruolo>(utente.ruolo);
  const [addendum, setAddendum] = useState(utente.addendum_firmato_il ?? "");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();

  function salva() {
    start(async () => {
      const r = await salvaUtente(utente.id, { nome, ruolo, addendum: addendum || null });
      setMsg(r.ok ? { ok: true, t: "Salvato." } : { ok: false, t: r.errore });
      if (r.ok) router.refresh();
    });
  }
  function attiva(v: boolean) {
    if (!v && !confirm(`Disattivare ${utente.nome || utente.email}? Perderà subito l'accesso.`)) return;
    start(async () => {
      const r = await impostaAttivo(utente.id, v, utente.nome || utente.email);
      setMsg(r.ok ? { ok: true, t: v ? "Utente riattivato." : "Utente disattivato." } : { ok: false, t: r.errore });
      if (r.ok) router.refresh();
    });
  }
  function azzeraMfa() {
    if (!confirm("Azzerare la doppia verifica? Al prossimo accesso dovrà configurarla di nuovo con il telefono.")) return;
    start(async () => {
      const r = await azzeraDoppiaVerifica(utente.id, utente.nome || utente.email);
      setMsg(r.ok ? { ok: true, t: "Doppia verifica azzerata." } : { ok: false, t: r.errore });
    });
  }
  function cambiaPw() {
    if (!passwordValida(pw)) return setMsg({ ok: false, t: REGOLA_PASSWORD });
    start(async () => {
      const r = await nuovaPassword(utente.id, pw, utente.nome || utente.email);
      setMsg(r.ok ? { ok: true, t: "Nuova password impostata: comunicala a voce." } : { ok: false, t: r.errore });
      if (r.ok) setPw("");
    });
  }

  return (
    <section className="card p-5 flex flex-col gap-4">
      <div>
        <div className="k">Utente selezionato</div>
        <h2 className="text-lg font-semibold">{utente.nome || utente.email}{!utente.attivo && <span className="tag ml-2">Disattivato</span>}</h2>
        <div className="text-sm text-text-secondary">{utente.email}</div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="u-nome">Nome</label><input id="u-nome" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
        <div>
          <label className="label" htmlFor="u-ruolo">Ruolo</label>
          <select id="u-ruolo" value={ruolo} disabled={sonoIo} onChange={(e) => setRuolo(e.target.value as Ruolo)}>
            {(Object.keys(RUOLO_LABEL) as Ruolo[]).map((r) => <option key={r} value={r}>{RUOLO_LABEL[r]}</option>)}
          </select>
        </div>
      </div>
      <p className="text-sm text-text-secondary -mt-2">{RUOLO_LABEL[ruolo]}: {RUOLO_COSA_FA[ruolo].toLowerCase()}.{RUOLI_CAMPO.includes(ruolo) ? " Vede solo nome, comune, P.IVA e data dei clienti direzionali; legge la Formazione e manda richieste e segnalazioni." : ""}</p>
      {RUOLI_CAMPO.includes(ruolo) && (
        <div>
          <label className="label" htmlFor="u-add">Addendum firmato il</label>
          <input id="u-add" type="date" max={oggiIso()} value={addendum} onChange={(e) => setAddendum(e.target.value)} className="!w-auto" />
          {!utente.addendum_firmato_il && <p className="text-xs text-text-secondary mt-1">Senza questa data l&apos;account non si può attivare. Inseriscila, salva, poi &quot;Riattiva utente&quot;.</p>}
        </div>
      )}

      {msg && <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"}`}>{msg.t}</div>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={salva} disabled={pending}>Salva</button>
        {!sonoIo && (utente.attivo
          ? <button className="btn btn-danger" onClick={() => attiva(false)} disabled={pending}>Disattiva utente</button>
          : <button className="btn" onClick={() => attiva(true)} disabled={pending}>Riattiva utente</button>)}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-text-secondary">Imposta una nuova password</summary>
        <div className="flex gap-2 mt-2">
          <label className="sr-only" htmlFor="u-pw">Nuova password</label>
          <input id="u-pw" type="text" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="almeno 12 caratteri" className="font-mono" />
          <button type="button" className="btn" onClick={() => setPw(passwordCasuale())}>Genera</button>
          <button className="btn" onClick={cambiaPw} disabled={pending || pw.length < 12}>Imposta</button>
        </div>
      </details>
      {!sonoIo && (
        <button className="btn btn-sm self-start" onClick={azzeraMfa} disabled={pending}>
          Azzera doppia verifica (telefono perso o cambiato)
        </button>
      )}
    </section>
  );
}
