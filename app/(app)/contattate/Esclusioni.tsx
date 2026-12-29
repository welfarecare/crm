"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { dataOra, giorno } from "@/lib/format";
import { sincronizzaAdesso } from "./azioni";
import { STATO_CONTATTO, type Contatto } from "./tipi";

type Incaricato = { id: string; azienda: string; dominio: string | null; incaricato: string | null; nota: string | null };
type Props = {
  fermi: Contatto[]; incaricati: Incaricato[];
  conteggi: { opposizione: number; pausa: number; ricontattabili: number };
  stato: { ultimo_sync: string | null; esito_sync: string | null } | null;
};

function csv(righe: string[][]) {
  return righe.map((r) => r.map((v) => `"${(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
}
function scarica(nome: string, testo: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + testo], { type: "text/csv;charset=utf-8" }));
  a.download = nome;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Esclusioni({ fermi, incaricati, conteggi, stato }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [nuovo, setNuovo] = useState({ azienda: "", dominio: "", incaricato: "", nota: "" });

  const scaricaEsclusioni = () => start(async () => {
    const { data, error } = await createClient().rpc("sl_esclusioni");
    if (error) return setMsg(error.message);
    scarica("esclusioni-smartlead.csv", csv([["valore", "motivo"], ...((data ?? []) as { valore: string; motivo: string }[]).map((x) => [x.valore, x.motivo])]));
  });
  const scaricaRicontattabili = () => start(async () => {
    const oggi = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
    const { data, error } = await createClient().from("sl_contatti").select("email, nome, azienda, dominio, campagna, stato_at")
      .eq("stato", "non_interessata").lte("ricontattabile_dal", oggi);
    if (error) return setMsg(error.message);
    scarica("di-nuovo-contattabili.csv", csv([["email", "nome", "azienda", "dominio", "campagna", "non interessata dal"], ...(data ?? []).map((x) => [x.email, x.nome ?? "", x.azienda ?? "", x.dominio ?? "", x.campagna ?? "", (x.stato_at as string).slice(0, 10)])]));
  });
  const sincronizza = () => start(async () => {
    const r = await sincronizzaAdesso();
    setMsg(`Sincronizzazione: ${r.esito}`);
    router.refresh();
  });
  const aggiungi = () => start(async () => {
    const { error } = await createClient().from("esclusioni_incaricati").insert({
      azienda: nuovo.azienda.trim(), dominio: nuovo.dominio.trim() || null, incaricato: nuovo.incaricato.trim() || null, nota: nuovo.nota.trim() || null,
    });
    if (error) return setMsg(error.message);
    setNuovo({ azienda: "", dominio: "", incaricato: "", nota: "" });
    setMsg("Aggiunta. Va in Smartlead alla prossima sincronizzazione.");
    router.refresh();
  });
  const togli = (id: string, nome: string) => {
    if (!confirm(`Togliere ${nome} dai clienti degli incaricati? In Smartlead il blocco già inviato resta finché non lo togli anche lì.`)) return;
    start(async () => {
      const { error } = await createClient().from("esclusioni_incaricati").delete().eq("id", id);
      if (error) return setMsg(error.message);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-3"><div className="text-2xl font-semibold">{conteggi.opposizione}</div><div className="text-sm">Mai più</div><div className="text-xs text-text-secondary">disiscritte o “non contattatemi”</div></div>
        <div className="card p-3"><div className="text-2xl font-semibold">{conteggi.pausa}</div><div className="text-sm">In pausa 12 mesi</div><div className="text-xs text-text-secondary">non interessate</div></div>
        <div className="card p-3"><div className="text-2xl font-semibold">{conteggi.ricontattabili}</div><div className="text-sm">Di nuovo contattabili</div><div className="text-xs text-text-secondary">scaricabili per una nuova campagna</div></div>
      </div>

      <div className="card p-4 text-sm">
        <strong>Chi è escluso dalle mail:</strong> clienti e trattative direzionali, aziende con richieste aperte degli incaricati, clienti degli incaricati (elenco sotto), mai più, in pausa, abbinamenti dubbi, indirizzi inesistenti o persone sbagliate (solo quell&apos;indirizzo).
        <p className="text-text-secondary mt-1">
          Ogni mattina il CRM aggiorna la lista blocchi di Smartlead. Ultima sincronizzazione: {stato?.ultimo_sync ? `${dataOra(stato.ultimo_sync)} · ${stato.esito_sync}` : "mai"}.
        </p>
        <div className="flex flex-wrap gap-2 mt-2">
          <button className="btn btn-sm" disabled={pending} onClick={scaricaEsclusioni}>Scarica esclusioni (CSV)</button>
          <button className="btn btn-sm" disabled={pending} onClick={sincronizza}>Sincronizza adesso</button>
          {conteggi.ricontattabili > 0 && <button className="btn btn-sm" disabled={pending} onClick={scaricaRicontattabili}>Scarica i di nuovo contattabili (CSV)</button>}
        </div>
        {msg && <p className="mt-2" role="status">{msg}</p>}
      </div>

      <div className="card overflow-x-auto">
        <div className="p-4 pb-1"><h2 className="font-semibold">Clienti degli incaricati ({incaricati.length})</h2>
          <p className="text-xs text-text-secondary">Esclusi dalle mail. Con il dominio web l&apos;esclusione è sicura; senza, il CRM la riconosce solo dal nome.</p></div>
        <div className="flex flex-wrap items-end gap-2 px-4 pb-3">
          <label className="text-xs"><span className="block text-text-secondary">Azienda *</span><input value={nuovo.azienda} onChange={(e) => setNuovo({ ...nuovo, azienda: e.target.value })} className="!min-h-9 !text-[13px] w-56" maxLength={200} /></label>
          <label className="text-xs"><span className="block text-text-secondary">Dominio web</span><input value={nuovo.dominio} onChange={(e) => setNuovo({ ...nuovo, dominio: e.target.value })} placeholder="es. forel.it" className="!min-h-9 !text-[13px] w-40" maxLength={200} /></label>
          <label className="text-xs"><span className="block text-text-secondary">Incaricato</span><input value={nuovo.incaricato} onChange={(e) => setNuovo({ ...nuovo, incaricato: e.target.value })} className="!min-h-9 !text-[13px] w-40" maxLength={100} /></label>
          <label className="text-xs"><span className="block text-text-secondary">Nota</span><input value={nuovo.nota} onChange={(e) => setNuovo({ ...nuovo, nota: e.target.value })} className="!min-h-9 !text-[13px] w-48" maxLength={300} /></label>
          <button className="btn btn-primary btn-sm" disabled={pending || nuovo.azienda.trim().length < 2} onClick={aggiungi}>+ Aggiungi</button>
        </div>
        {incaricati.length > 0 && (
          <table className="tabella">
            <thead><tr><th>Azienda</th><th>Dominio</th><th>Incaricato</th><th>Nota</th><th></th></tr></thead>
            <tbody>{incaricati.map((i) => (
              <tr key={i.id}><td>{i.azienda}</td><td>{i.dominio ?? <span className="text-text-secondary">—</span>}</td><td>{i.incaricato ?? "—"}</td><td className="text-sm">{i.nota ?? ""}</td>
                <td><button className="text-xs underline text-text-secondary" disabled={pending} onClick={() => togli(i.id, i.azienda)}>Togli</button></td></tr>
            ))}</tbody>
          </table>
        )}
      </div>

      <div className="card overflow-x-auto">
        <div className="p-4 pb-1"><h2 className="font-semibold">Non ricontattare</h2></div>
        {fermi.length === 0 ? <p className="px-4 pb-4 text-sm text-text-secondary">Nessuno, per ora.</p> : (
          <table className="tabella">
            <thead><tr><th>Azienda / contatto</th><th>Motivo</th><th>Dal</th><th>Ricontattabile</th></tr></thead>
            <tbody>{fermi.map((c) => (
              <tr key={c.id}>
                <td>{c.azienda ?? "—"}<div className="text-xs text-text-secondary">{c.email}</div></td>
                <td>{STATO_CONTATTO[c.stato]}{(c.stato === "rimbalzo" || c.stato === "persona_sbagliata") && <div className="text-xs text-text-secondary">l&apos;azienda resta contattabile</div>}</td>
                <td className="whitespace-nowrap">{giorno(c.stato_at.slice(0, 10))}</td>
                <td className="whitespace-nowrap">{c.stato === "non_interessata" ? `dal ${giorno(c.ricontattabile_dal)}` : c.stato === "opposizione" ? "mai" : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
