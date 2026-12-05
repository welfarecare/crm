"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { data, giorno, oggiIso } from "@/lib/format";
import { CAMPO_LABEL, type Cliente, type Referente } from "@/lib/types";

export type Modifica = { campo: string; valore_vecchio: string | null; valore_nuovo: string | null; fonte: string; created_at: string; utente: { nome: string } | null };

type Props = {
  cliente: Cliente & { autore: { nome: string } | null };
  referenti: Referente[];
  modifiche: Modifica[];
  gestisce: boolean;
  chiudi: string;
};

const CAMPI: { k: keyof Cliente; label: string; tipo?: string; largo?: boolean }[] = [
  { k: "ragione_sociale", label: "Ragione sociale", largo: true },
  { k: "piva", label: "P.IVA" },
  { k: "diretto_dal", label: "Cliente diretto dal", tipo: "date" },
  { k: "indirizzo", label: "Indirizzo", largo: true },
  { k: "comune", label: "Comune" },
  { k: "provincia", label: "Provincia" },
  { k: "cap", label: "CAP" },
  { k: "telefono", label: "Telefono" },
  { k: "email", label: "Mail", tipo: "email" },
  { k: "sito", label: "Sito" },
];

function errore(e: { code?: string; message: string }) {
  if (e.code === "23505") return "Esiste già un cliente con questa P.IVA.";
  return e.message;
}

export default function SchedaCliente({ cliente: c, referenti, modifiche, gestisce, chiudi }: Props) {
  const router = useRouter();
  const [modo, setModo] = useState<"vedi" | "modifica" | "cessa">("vedi");
  const [f, setF] = useState(() => Object.fromEntries([...CAMPI.map((x) => [x.k, String(c[x.k] ?? "")]), ["note", c.note ?? ""]]) as Record<string, string>);
  const [cessa, setCessa] = useState({ data: oggiIso(), motivo: "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pending, start] = useTransition();
  const sb = createClient();

  function salva(e: React.FormEvent) {
    e.preventDefault();
    if (!f.ragione_sociale.trim()) return setMsg({ ok: false, t: "La ragione sociale è obbligatoria." });
    start(async () => {
      const dati = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
      if (!dati.diretto_dal) dati.diretto_dal = c.diretto_dal;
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

  function riattiva() {
    if (!confirm(`Rendere di nuovo ${c.ragione_sociale} cliente diretto? Tornerà visibile agli agenti.`)) return;
    start(async () => {
      const { error } = await sb.rpc("riattiva_cliente", { p_cliente: c.id });
      if (error) return setMsg({ ok: false, t: error.message });
      router.refresh();
    });
  }

  const indirizzo = [c.indirizzo, [c.cap, c.comune].filter(Boolean).join(" ") + (c.provincia ? ` (${c.provincia})` : "")].filter((x) => x && x.trim()).join(", ");

  return (
    <section className="card p-5 flex flex-col gap-1">
      <div className="flex justify-between items-start gap-2">
        <div>
          {c.attivo
            ? <span className="tag tag-blue">Cliente diretto dal {giorno(c.diretto_dal)}</span>
            : <span className="tag tag-warn">Non più cliente diretto dal {giorno(c.cessato_il)}</span>}
          <h2 className="text-xl font-semibold mt-2 mb-3">{c.ragione_sociale}</h2>
        </div>
        <div className="flex gap-1.5">
          {gestisce && modo === "vedi" && <button className="btn btn-sm" onClick={() => { setMsg(null); setModo("modifica"); }}>Modifica</button>}
          <Link href={chiudi} className="btn btn-sm" aria-label="Chiudi la scheda" scroll={false}>✕</Link>
        </div>
      </div>

      {!c.attivo && (
        <div className="avviso avviso-warn mb-3 text-sm">
          Motivo: {c.cessato_motivo ?? "—"}. Non compare più agli agenti.
        </div>
      )}

      {modo === "modifica" ? (
        <form onSubmit={salva} autoComplete="off" className="grid grid-cols-2 gap-3">
          {CAMPI.map((x) => (
            <div key={x.k} className={x.largo ? "col-span-2" : ""}>
              <label className="label" htmlFor={`e-${x.k}`}>{x.label}</label>
              <input id={`e-${x.k}`} type={x.tipo ?? "text"} value={f[x.k]} required={x.k === "ragione_sociale" || x.k === "diretto_dal"} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} />
            </div>
          ))}
          <div className="col-span-2"><label className="label" htmlFor="e-note">Note</label><textarea id="e-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          {msg && !msg.ok && <div className="avviso avviso-err col-span-2">{msg.t}</div>}
          <div className="col-span-2 flex gap-2">
            <button className="btn btn-primary" disabled={pending}>Salva</button>
            <button type="button" className="btn" onClick={() => { setModo("vedi"); setMsg(null); }}>Annulla</button>
          </div>
        </form>
      ) : (
        <>
          <Voce k="P.IVA" v={c.piva} />
          <Voce k="Indirizzo" v={indirizzo} />
          <Voce k="Telefono · Mail" v={[c.telefono, c.email].filter(Boolean).join(" · ")} />
          {c.sito && <Voce k="Sito" v={c.sito} />}
          <Referenti clienteId={c.id} referenti={referenti} gestisce={gestisce} />
          {c.note && <Voce k="Note" v={c.note} pre />}
          {msg && <div className={`avviso ${msg.ok ? "avviso-ok" : "avviso-err"} text-sm`}>{msg.t}</div>}
        </>
      )}

      <div className="border-t border-surface-muted pt-3 mt-2">
        <div className="k mb-1.5">Cronologia</div>
        <ul className="list-disc pl-5 text-sm text-text-secondary flex flex-col gap-1">
          {modifiche.map((m, i) => (
            <li key={i}>
              {data(m.created_at)} · {descrivi(m)}
              {(m.utente?.nome || m.fonte === "import") && <span> ({[m.fonte === "import" ? "import" : "", m.utente?.nome].filter(Boolean).join(", ")})</span>}
            </li>
          ))}
          <li>{data(c.created_at)} · inserito nel CRM{c.autore?.nome ? ` (${c.autore.nome})` : ""}</li>
        </ul>
      </div>

      {gestisce && modo !== "modifica" && (c.attivo ? (
        modo === "cessa" ? (
          <form onSubmit={confermaCessa} className="mt-3 flex flex-col gap-3 border border-[#f1c4bf] rounded-lg p-4">
            <div className="font-semibold text-sm">Non è più cliente diretto</div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="c-data">Dal</label><input id="c-data" type="date" value={cessa.data} onChange={(e) => setCessa({ ...cessa, data: e.target.value })} /></div>
              <div className="col-span-2"><label className="label" htmlFor="c-motivo">Motivo</label><input id="c-motivo" required value={cessa.motivo} onChange={(e) => setCessa({ ...cessa, motivo: e.target.value })} placeholder="es. contratto scaduto, passato a un agente" /></div>
            </div>
            {msg && !msg.ok && <div className="avviso avviso-err text-sm">{msg.t}</div>}
            <div className="flex gap-2">
              <button className="btn btn-danger" disabled={pending}>Conferma</button>
              <button type="button" className="btn" onClick={() => { setModo("vedi"); setMsg(null); }}>Annulla</button>
            </div>
          </form>
        ) : (
          <div className="mt-3 flex flex-col gap-1">
            <button className="btn btn-danger self-start" onClick={() => { setMsg(null); setModo("cessa"); }}>Non è più cliente diretto…</button>
            <span className="text-xs text-text-secondary">Sparisce dalla vista degli agenti ma resta nello storico, con data e motivo.</span>
          </div>
        )
      ) : (
        <button className="btn self-start mt-3" onClick={riattiva} disabled={pending}>È di nuovo cliente diretto</button>
      ))}
    </section>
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
  if (m.campo === "attivo") return m.valore_nuovo === "true" ? "tornato cliente diretto" : "segnato come non più cliente diretto";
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
