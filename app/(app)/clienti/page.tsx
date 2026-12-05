import Link from "next/link";
import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dataOra, giorno, numero } from "@/lib/format";
import { RUOLI_DETTAGLI, RUOLI_GESTIONE, type Cliente, type Referente, type Ruolo } from "@/lib/types";
import PresaVisione from "./PresaVisione";
import SchedaCliente, { type Modifica } from "./SchedaCliente";

const PER_PAGINA = 50;
const pulito = (v: unknown) => String(v ?? "").replace(/[,()%*\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export default async function ClientiPage({ searchParams }: PageProps<"/clienti">) {
  const p = await richiediProfilo();
  const sp = await searchParams;
  if (!RUOLI_DETTAGLI.includes(p.ruolo)) return <VistaConsultazione q={pulito(sp.q)} regione={pulito(sp.regione)} />;
  return <VistaUfficio sp={sp} gestisce={RUOLI_GESTIONE.includes(p.ruolo)} />;
}

// ---------------------------------------------------------------------------
// Agenti e incaricati: solo nome, comune, P.IVA e data
// ---------------------------------------------------------------------------
type Riga = { id: string; ragione_sociale: string; comune: string | null; provincia: string | null; regione: string | null; piva: string | null; diretto_dal: string; nuovo: boolean; cliente_di: string | null };
type Stato = { aggiornato_at: string; presa_visione_at: string | null; da_confermare: boolean; nuovi: number; totale: number };

async function VistaConsultazione({ q, regione }: { q: string; regione: string }) {
  const supabase = await createClient();
  const [{ data: righe, error }, { data: regioni }, { data: stato }] = await Promise.all([
    supabase.rpc("elenco_clienti_diretti", { p_testo: q || null, p_comune: null, p_regione: regione || null }),
    supabase.rpc("regioni_clienti_diretti"),
    supabase.rpc("stato_elenco"),
  ]);
  const lista = (righe ?? []) as Riga[];
  const s = stato as Stato | null;
  const filtrato = !!(q || regione);

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold">Clienti direzionali</h1>
        <p className="text-sm text-text-secondary">
          Aziende già seguite: quelle con <strong>gestione direzionale</strong> le segue la direzione WelfareCare, le altre sono clienti di un incaricato. Non contattarle; se una di queste ti contatta, rimandala alla direzione o all&apos;incaricato indicato.
        </p>
        <p className="text-xs text-text-secondary mt-1">Hai notizie su un&apos;azienda? <Link href="/segnalazioni">Mandaci una segnalazione</Link>.</p>
      </div>

      {s && (s.da_confermare ? (
        <div className="avviso avviso-warn flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong>L&apos;elenco è stato aggiornato il {dataOra(s.aggiornato_at)}.</strong>
            {s.nuovi > 0 && <> {s.nuovi === 1 ? "1 cliente nuovo" : `${s.nuovi} clienti nuovi`} dalla tua ultima presa visione.</>}
            {!s.presa_visione_at && <> Consultalo e conferma di averlo letto.</>}
          </div>
          <PresaVisione />
        </div>
      ) : (
        <div className="avviso avviso-ok">Hai preso visione dell&apos;elenco il {dataOra(s.presa_visione_at)}: da allora non è cambiato.</div>
      ))}

      <form className="card p-4 grid gap-3 sm:grid-cols-[2fr_1fr_auto] items-end">
        <div><label className="label" htmlFor="q">Cerca azienda</label><input id="q" name="q" defaultValue={q} placeholder="Nome, P.IVA, comune o regione" /></div>
        <div>
          <label className="label" htmlFor="regione">Regione</label>
          <select id="regione" name="regione" defaultValue={regione}>
            <option value="">Tutte</option>
            {((regioni ?? []) as { regione: string }[]).map((r) => <option key={r.regione} value={r.regione}>{r.regione}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-primary">Cerca</button>
          {filtrato && <Link className="btn" href="/clienti">Tutti</Link>}
        </div>
      </form>

      {error && <div className="avviso avviso-err">{error.message}</div>}
      <div className="text-sm text-text-secondary">
        {filtrato ? `${numero(lista.length)} risultati su ${numero(s?.totale)} clienti` : `${numero(lista.length)} clienti direzionali`}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {lista.map((c) => (
          <article key={c.id} className="card p-4 flex flex-col gap-1">
            <div className="flex justify-between gap-2 items-start">
              <span className="text-[11px] font-semibold tracking-wide text-accent-text">{c.cliente_di ? "CLIENTE GIÀ SEGUITO" : "CLIENTE DIREZIONALE WELFARECARE"}</span>
              {c.nuovo && <span className="tag tag-warn">nuovo</span>}
            </div>
            <div className="font-semibold text-lg leading-snug">{c.ragione_sociale}</div>
            <div className="text-sm text-text-secondary">
              {[c.comune && `${c.comune}${c.provincia ? ` (${c.provincia})` : ""}`, c.regione, c.piva && `P.IVA ${c.piva}`].filter(Boolean).join(" · ") || "—"}
            </div>
            <div className="text-sm">{c.cliente_di ? <>Cliente di <strong className="font-semibold">{c.cliente_di}</strong></> : <>Gestita dalla direzione dal {giorno(c.diretto_dal)}</>}</div>
          </article>
        ))}
      </div>
      {lista.length === 0 && (
        <div className="card p-5 text-sm">
          {filtrato ? <><strong>Nessun cliente trovato.</strong> Se un&apos;azienda non compare nella ricerca, non è un cliente direzionale.</> : "L'elenco è ancora vuoto."}
        </div>
      )}
      {lista.length > 0 && <p className="text-xs text-text-secondary">Se un&apos;azienda non compare nella ricerca, non è un cliente direzionale.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ufficio, direzione, amministratore: elenco + scheda completa
// ---------------------------------------------------------------------------
type RigaUfficio = Pick<Cliente, "id" | "ragione_sociale" | "comune" | "provincia" | "regione" | "diretto_dal" | "attivo" | "cessato_il"> & {
  clienti_seguiti: { utente: { nome: string } | null }[];
};

async function VistaUfficio({ sp, gestisce }: { sp: Record<string, string | string[] | undefined>; gestisce: boolean }) {
  const q = pulito(sp.q);
  const stato = ["attivi", "cessati", "tutti"].includes(String(sp.stato)) ? String(sp.stato) : "attivi";
  const pagina = Math.max(1, Number(sp.p ?? 1) || 1);
  const sel = /^[0-9a-f-]{36}$/i.test(String(sp.c ?? "")) ? String(sp.c) : null;
  const supabase = await createClient();

  let query = supabase
    .from("clienti")
    .select("id, ragione_sociale, comune, provincia, regione, diretto_dal, attivo, cessato_il, clienti_seguiti(utente:profili(nome))", { count: "exact" })
    .order("ragione_sociale")
    .range((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA - 1);
  if (stato === "attivi") query = query.eq("attivo", true);
  if (stato === "cessati") query = query.eq("attivo", false);
  if (q) {
    const cifre = q.replace(/\D/g, "");
    const filtri = [`ragione_sociale.ilike.%${q}%`, `comune.ilike.%${q}%`, `regione.ilike.%${q}%`];
    if (cifre.length >= 4) filtri.push(`piva_norm.ilike.%${cifre}%`, `telefono.ilike.%${cifre}%`);
    query = query.or(filtri.join(","));
  }

  const [{ data, count, error }, { count: attivi }, scheda] = await Promise.all([
    query,
    supabase.from("clienti").select("id", { count: "exact", head: true }).eq("attivo", true),
    sel ? caricaScheda(sel) : Promise.resolve(null),
  ]);
  const righe = (data ?? []) as unknown as RigaUfficio[];
  const totale = count ?? 0;
  const pagine = Math.max(1, Math.ceil(totale / PER_PAGINA));
  const link = (extra: Record<string, string>) => {
    const u = new URLSearchParams({ ...(q && { q }), ...(stato !== "attivi" && { stato }), ...(pagina > 1 && { p: String(pagina) }), ...(sel && { c: sel }), ...extra });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return `/clienti?${u}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-2xl font-semibold">
          Clienti direzionali <span className="text-base font-normal text-text-secondary">· {numero(attivi)} attivi</span>
        </h1>
        {gestisce && <Link href="/nuovo" className="btn btn-primary">+ Nuovo cliente / Import</Link>}
      </div>

      <div className="grid gap-5 xl:grid-cols-5">
        <section className={`card overflow-x-auto self-start xl:col-span-3 ${scheda ? "order-2 xl:order-1" : ""}`}>
          <form className="p-3.5 flex flex-wrap gap-2.5 border-b border-surface-muted">
            <label htmlFor="q" className="sr-only">Cerca</label>
            <input id="q" name="q" defaultValue={q} placeholder="Nome, P.IVA, comune, regione" className="!w-auto flex-[2_1_220px]" />
            <label htmlFor="stato" className="sr-only">Stato</label>
            <select id="stato" name="stato" defaultValue={stato} className="!w-auto flex-[1_1_140px]">
              <option value="attivi">Attivi</option>
              <option value="cessati">Non più clienti</option>
              <option value="tutti">Tutti</option>
            </select>
            <button className="btn">Cerca</button>
          </form>
          {error && <div className="avviso avviso-err m-3">{error.message}</div>}
          <table className="tabella">
            <thead><tr><th>Azienda</th><th>Dove</th><th>Cliente di</th><th>Dal</th></tr></thead>
            <tbody>
              {righe.map((c) => {
                const seguito = c.clienti_seguiti.map((x) => x.utente?.nome).filter(Boolean).join(", ");
                return (
                  <tr key={c.id} className={sel === c.id ? "bg-accent-bg" : ""}>
                    <td>
                      <Link href={link({ c: c.id })} className={sel === c.id ? "font-semibold" : ""} scroll={false}>{c.ragione_sociale}</Link>
                      {!c.attivo && <span className="tag ml-2">non più cliente</span>}
                    </td>
                    <td>{c.comune ? `${c.comune}${c.provincia ? ` (${c.provincia})` : ""}` : ""}{c.regione ? <div className={c.comune ? "text-xs text-text-secondary" : ""}>{c.regione}</div> : !c.comune && "—"}</td>
                    <td>{seguito || <span className="text-text-secondary">Direzione</span>}</td>
                    <td className="whitespace-nowrap">{giorno(c.diretto_dal)}</td>
                  </tr>
                );
              })}
              {righe.length === 0 && (
                <tr><td colSpan={4} className="text-text-secondary">
                  {q || stato !== "attivi" ? "Nessun cliente trovato." : gestisce ? <>Ancora nessun cliente. <Link href="/nuovo">Aggiungi il primo o importa un file</Link>.</> : "Ancora nessun cliente."}
                </td></tr>
              )}
            </tbody>
          </table>
          {pagine > 1 && (
            <div className="flex items-center justify-between text-sm text-text-secondary p-3.5 border-t border-surface-muted">
              <span>{numero(totale)} clienti</span>
              <div className="flex gap-2 items-center">
                {pagina > 1 && <Link className="btn btn-sm" href={link({ p: String(pagina - 1) })}>← Precedenti</Link>}
                <span>Pagina {pagina} di {pagine}</span>
                {pagina < pagine && <Link className="btn btn-sm" href={link({ p: String(pagina + 1) })}>Successive →</Link>}
              </div>
            </div>
          )}
        </section>

        <div className={`xl:col-span-2 ${scheda ? "order-1 xl:order-2" : ""}`}>
          {scheda ? (
            <SchedaCliente key={scheda.cliente.id + scheda.cliente.updated_at} {...scheda} gestisce={gestisce} chiudi={link({ c: "" })} />
          ) : (
            <div className="card p-5 text-sm text-text-secondary">Seleziona un cliente per vedere la scheda completa{gestisce ? " e modificarla" : ""}.</div>
          )}
        </div>
      </div>
    </div>
  );
}

async function caricaScheda(id: string) {
  const supabase = await createClient();
  const [{ data: cliente }, { data: referenti }, { data: modifiche }, { data: seguiti }, { data: campo }] = await Promise.all([
    supabase.from("clienti").select("*, autore:profili!clienti_created_by_fkey(nome)").eq("id", id).maybeSingle(),
    supabase.from("referenti_clienti").select("id, nome, ruolo, telefono, email").eq("cliente_id", id).order("created_at"),
    supabase.from("modifiche_clienti").select("campo, valore_vecchio, valore_nuovo, fonte, created_at, utente:profili(nome)").eq("cliente_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("clienti_seguiti").select("utente_id").eq("cliente_id", id),
    supabase.from("profili").select("id, nome, email, ruolo, attivo").in("ruolo", ["agente", "incaricato"]).order("nome"),
  ]);
  if (!cliente) return null;
  return {
    cliente: cliente as Cliente & { updated_at: string; autore: { nome: string } | null },
    referenti: (referenti ?? []) as Referente[],
    modifiche: (modifiche ?? []) as unknown as Modifica[],
    seguiti: (seguiti ?? []).map((x) => x.utente_id as string),
    persone: (campo ?? []) as { id: string; nome: string; email: string; ruolo: Ruolo; attivo: boolean }[],
  };
}
