import Link from "next/link";
import { richiediProfilo, livelloMfa } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { data, dataOra, giorno, giornoOra, numero } from "@/lib/format";
import { RUOLI_CAMPO, RUOLO_COSA_FA, RUOLO_LABEL, destinatariDi, type Contenuto, type Profilo } from "@/lib/types";
import GestioneRegolamento, { type Regolamento } from "./GestioneRegolamento";
import DettaglioUtente from "./DettaglioUtente";
import NuovoUtente from "./NuovoUtente";
import Segnalazioni from "./Segnalazioni";

const LIMITE_GRATUITO = 500 * 1024 * 1024;

export default async function ControlloPage({ searchParams }: PageProps<"/controllo">) {
  const me = await richiediProfilo(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data: utenti }, { data: visioni }, { data: sistema }, { data: registro }, { data: segnalazioni }, { data: contenuti }, { data: letture }, { data: regolamenti }, { data: conferme }] = await Promise.all([
    supabase.from("profili").select("*").order("attivo", { ascending: false }).order("ruolo").order("nome"),
    supabase.rpc("prese_visione_utenti"),
    supabase.rpc("stato_sistema"),
    supabase.from("registro_attivita").select("azione, created_at, utente:profili(nome)").order("created_at", { ascending: false }).limit(50),
    supabase.from("segnalazioni").select("*, autore:profili!segnalazioni_utente_id_fkey(nome, ruolo)").order("created_at", { ascending: false }).limit(200),
    supabase.from("contenuti").select("id, destinatari").eq("pubblicato", true).eq("archiviato", false),
    supabase.from("letture").select("contenuto_id, utente_id"),
    supabase.from("regolamenti").select("id, versione, in_vigore_dal, nota, file_path, file_nome, created_at").order("created_at", { ascending: false }),
    supabase.from("conferme_regolamento").select("regolamento_id, utente_id, confermato_at"),
  ]);
  const [slValutare, slAvvisi, { data: slStato }] = await Promise.all([
    supabase.from("sl_risposte").select("id", { count: "exact", head: true }).eq("stato", "da_valutare").then((r) => r.count ?? 0),
    supabase.from("avvisi").select("id", { count: "exact", head: true }).eq("letto", false).then((r) => r.count ?? 0),
    supabase.from("sl_stato").select("ultimo_evento, ultimo_sync, esito_sync").eq("id", 1).maybeSingle(),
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
  const s = sistema as { db_bytes: number; clienti: number; trattative: number; in_scadenza: number; scadute: number; non_attivi: number; utenti: number; aggiornato_at: string } | null;
  const versioni = (regolamenti ?? []) as Regolamento[];
  const attuale = versioni[0] ?? null;
  const confermaDi = new Map(((conferme ?? []) as { regolamento_id: string; utente_id: string; confermato_at: string }[])
    .filter((c) => c.regolamento_id === attuale?.id).map((c) => [c.utente_id, c.confermato_at]));
  const campoAttivi = lista.filter((u) => u.attivo && RUOLI_CAMPO.includes(u.ruolo));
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

      <section className={`card p-4 flex flex-wrap items-center justify-between gap-3 ${slValutare + slAvvisi ? "border-l-4 !border-l-[#d9a400]" : ""}`}>
        <div>
          <div className="k">Smartlead</div>
          <div className="text-lg font-semibold">{numero(slValutare)} rispost{slValutare === 1 ? "a" : "e"} da valutare · {numero(slAvvisi)} avvis{slAvvisi === 1 ? "o" : "i"}</div>
          <div className="text-xs text-text-secondary">
            Ultimo evento: {slStato?.ultimo_evento ? dataOra(slStato.ultimo_evento) : "nessuno"} · esclusioni: {slStato?.ultimo_sync ? `${dataOra(slStato.ultimo_sync)} (${slStato.esito_sync})` : "mai sincronizzate"}
          </div>
        </div>
        <Link href="/contattate" className="btn btn-sm">Apri le contattate</Link>
      </section>

      <Segnalazioni righe={(segnalazioni ?? []) as unknown as Parameters<typeof Segnalazioni>[0]["righe"]} />

      <section className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="k">Database (piano gratuito: 500 MB)</div>
          <div className="text-xl font-semibold">{s ? `${(s.db_bytes / 1024 / 1024).toFixed(0)} MB` : "—"}</div>
          <div className="h-2 rounded-full bg-surface-muted mt-2 overflow-hidden"><div className={`h-full ${percento >= 70 ? "bg-danger" : "bg-accent"}`} style={{ width: `${Math.min(100, percento)}%` }} /></div>
        </div>
        <div className="card p-4"><div className="k">Riservate (di cui in trattativa)</div><div className="text-xl font-semibold">{numero(s?.clienti)} <span className="text-base font-normal text-text-secondary">({numero(s?.trattative)})</span></div></div>
        <div className="card p-4"><div className="k">In scadenza 30 gg · scadute</div><div className="text-xl font-semibold"><Link href="/clienti?stato=scadenza">{numero(s?.in_scadenza)}</Link> · <Link href="/clienti?stato=scadute">{numero(s?.scadute)}</Link></div></div>
        <div className="card p-4"><div className="k">Elenco aggiornato il</div><div className="text-xl font-semibold">{data(s?.aggiornato_at)}</div></div>
      </section>

      <GestioneRegolamento versioni={versioni} persone={campoAttivi.map((u) => ({ id: u.id, nome: u.nome || u.email, confermato_at: confermaDi.get(u.id) ?? null }))} />

      <div className="grid gap-5 xl:grid-cols-5">
        <section className="card xl:col-span-3 overflow-x-auto self-start">
          <div className="p-4 pb-1"><h2 className="font-semibold">Utenti</h2></div>
          <table className="tabella">
            <thead><tr><th>Nome</th><th>Ruolo</th><th>Addendum</th><th>Regolamento</th><th>Presa visione dell&apos;elenco</th><th>Formazione letta</th><th>Ultimo accesso</th><th>Stato</th></tr></thead>
            <tbody>
              {lista.map((u) => {
                const consulta = u.ruolo === "agente" || u.ruolo === "incaricato";
                const v = visione.get(u.id);
                const aggiornata = v && s && new Date(v.versione) >= new Date(s.aggiornato_at);
                return (
                  <tr key={u.id} className={sel?.id === u.id ? "bg-accent-bg" : ""}>
                    <td><Link href={`/controllo?u=${u.id}`}>{u.nome || u.email}</Link><div className="text-xs text-text-secondary">{u.email}</div></td>
                    <td>{RUOLO_LABEL[u.ruolo]}<div className="text-xs text-text-secondary">{RUOLO_COSA_FA[u.ruolo]}</div></td>
                    <td className="text-sm whitespace-nowrap">{!consulta ? <span className="text-text-secondary">—</span> : u.addendum_firmato_il ? giorno(u.addendum_firmato_il) : <span className="tag tag-warn">manca</span>}</td>
                    <td className="text-sm whitespace-nowrap">{!consulta || !attuale ? <span className="text-text-secondary">—</span> : confermaDi.get(u.id) ? data(confermaDi.get(u.id)) : <span className="tag tag-warn">da confermare</span>}</td>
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
          <p className="text-xs text-text-secondary p-4 pt-2">&quot;Da aggiornare&quot;: l&apos;elenco è cambiato dopo l&apos;ultima presa visione. Agenti e incaricati senza data dell&apos;addendum non si possono attivare. Disattivare un utente blocca subito l&apos;accesso.</p>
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
