import Link from "next/link";
import { richiediProfilo, livelloMfa } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { data, giornoOra, numero } from "@/lib/format";
import { RUOLO_COSA_FA, RUOLO_LABEL, destinatariDi, type Contenuto, type Profilo } from "@/lib/types";
import DettaglioUtente from "./DettaglioUtente";
import NuovoUtente from "./NuovoUtente";
import Segnalazioni from "./Segnalazioni";

const LIMITE_GRATUITO = 500 * 1024 * 1024;

export default async function ControlloPage({ searchParams }: PageProps<"/controllo">) {
  const me = await richiediProfilo(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data: utenti }, { data: visioni }, { data: sistema }, { data: registro }, { data: segnalazioni }, { data: contenuti }, { data: letture }] = await Promise.all([
    supabase.from("profili").select("*").order("attivo", { ascending: false }).order("ruolo").order("nome"),
    supabase.rpc("prese_visione_utenti"),
    supabase.rpc("stato_sistema"),
    supabase.from("registro_attivita").select("azione, created_at, utente:profili(nome)").order("created_at", { ascending: false }).limit(50),
    supabase.from("segnalazioni").select("*, autore:profili!segnalazioni_utente_id_fkey(nome, ruolo)").order("created_at", { ascending: false }).limit(200),
    supabase.from("contenuti").select("id, destinatari").eq("pubblicato", true).eq("archiviato", false),
    supabase.from("letture").select("contenuto_id, utente_id"),
  ]);

  // ultimo accesso (solo con doppia verifica attiva: il server lo legge con la chiave riservata)
  const accessi = new Map<string, string | null>();
  if ((await livelloMfa()).attuale === "aal2") {
    const { data: au } = await createAdminClient().auth.admin.listUsers({ perPage: 1000 });
    au?.users.forEach((u) => accessi.set(u.id, u.last_sign_in_at ?? null));
  }

  const lista = (utenti ?? []) as Profilo[];
  const visione = new Map(((visioni ?? []) as { utente_id: string; ultima: string; versione: string }[]).map((v) => [v.utente_id, v]));
  const sel = lista.find((u) => u.id === sp.u) ?? null;
  const s = sistema as { db_bytes: number; clienti: number; non_attivi: number; utenti: number; aggiornato_at: string } | null;
  const percento = s ? Math.round((s.db_bytes / LIMITE_GRATUITO) * 100) : 0;
  type Reg = { azione: string; created_at: string; utente: { nome: string } | null };
  const pubblicati = (contenuti ?? []) as Pick<Contenuto, "id" | "destinatari">[];
  const lette = new Set((letture ?? []).map((l) => `${l.contenuto_id}|${l.utente_id}`));
  const formazione = (u: Profilo) => {
    const suoi = pubblicati.filter((c) => destinatariDi(c.destinatari).includes(u.ruolo));
    return { letti: suoi.filter((c) => lette.has(`${c.id}|${u.id}`)).length, totale: suoi.length };
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Centro di controllo</h1>
        <p className="text-sm text-text-secondary">Visibile solo all&apos;amministratore.</p>
      </div>

      <Segnalazioni righe={(segnalazioni ?? []) as unknown as Parameters<typeof Segnalazioni>[0]["righe"]} />

      <section className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="k">Database (piano gratuito: 500 MB)</div>
          <div className="text-xl font-semibold">{s ? `${(s.db_bytes / 1024 / 1024).toFixed(0)} MB` : "—"}</div>
          <div className="h-2 rounded-full bg-surface-muted mt-2 overflow-hidden"><div className={`h-full ${percento >= 70 ? "bg-danger" : "bg-accent"}`} style={{ width: `${Math.min(100, percento)}%` }} /></div>
        </div>
        <div className="card p-4"><div className="k">Clienti eventi aziendali</div><div className="text-xl font-semibold">{numero(s?.clienti)}</div></div>
        <div className="card p-4"><div className="k">Non più clienti</div><div className="text-xl font-semibold">{numero(s?.non_attivi)}</div></div>
        <div className="card p-4"><div className="k">Elenco aggiornato il</div><div className="text-xl font-semibold">{data(s?.aggiornato_at)}</div></div>
      </section>

      <div className="grid gap-5 xl:grid-cols-5">
        <section className="card xl:col-span-3 overflow-x-auto self-start">
          <div className="p-4 pb-1"><h2 className="font-semibold">Utenti</h2></div>
          <table className="tabella">
            <thead><tr><th>Nome</th><th>Ruolo</th><th>Cosa può fare</th><th>Presa visione dell&apos;elenco</th><th>Formazione letta</th><th>Ultimo accesso</th><th>Stato</th></tr></thead>
            <tbody>
              {lista.map((u) => {
                const consulta = u.ruolo === "agente" || u.ruolo === "incaricato";
                const v = visione.get(u.id);
                const aggiornata = v && s && new Date(v.versione) >= new Date(s.aggiornato_at);
                return (
                  <tr key={u.id} className={sel?.id === u.id ? "bg-accent-bg" : ""}>
                    <td><Link href={`/controllo?u=${u.id}`}>{u.nome || u.email}</Link><div className="text-xs text-text-secondary">{u.email}</div></td>
                    <td>{RUOLO_LABEL[u.ruolo]}</td>
                    <td className="text-sm">{RUOLO_COSA_FA[u.ruolo]}</td>
                    <td className="text-sm whitespace-nowrap">
                      {!consulta ? <span className="text-text-secondary">—</span>
                        : !v ? <span className="tag tag-warn">mai</span>
                        : <>{data(v.ultima)} {aggiornata ? <span className="tag">aggiornata</span> : <span className="tag tag-warn">da aggiornare</span>}</>}
                    </td>
                    <td className="text-sm whitespace-nowrap">{(() => { const f = formazione(u); return f.totale ? `${f.letti} su ${f.totale}` : "—"; })()}</td>
                    <td className="text-sm whitespace-nowrap">{accessi.size ? (accessi.get(u.id) ? data(accessi.get(u.id)) : "mai") : "—"}</td>
                    <td>{u.attivo ? <span className="tag tag-blue">Attivo</span> : <span className="tag">Disattivato</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-xs text-text-secondary p-4 pt-2">&quot;Da aggiornare&quot;: l&apos;elenco è cambiato dopo l&apos;ultima presa visione. Disattivare un utente blocca subito l&apos;accesso.</p>
        </section>

        <div className="xl:col-span-2 flex flex-col gap-5">
          {sel ? (
            <DettaglioUtente key={sel.id} utente={sel} sonoIo={sel.id === me.id} />
          ) : (
            <div className="card p-5 text-sm text-text-secondary">Seleziona un utente per modificarne nome, ruolo, password e accesso.</div>
          )}
          <NuovoUtente />
        </div>
      </div>

      <section className="card p-5 overflow-x-auto">
        <h2 className="font-semibold mb-2">Registro attività</h2>
        <table className="tabella">
          <tbody>
            {((registro ?? []) as unknown as Reg[]).map((r, i) => (
              <tr key={i}><td className="text-text-secondary whitespace-nowrap w-44">{giornoOra(r.created_at)}</td><td><strong>{r.utente?.nome ?? "—"}</strong> {r.azione}</td></tr>
            ))}
            {(registro ?? []).length === 0 && <tr><td className="text-text-secondary">Ancora nessuna attività.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
