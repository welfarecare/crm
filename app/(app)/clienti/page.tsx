import Link from "next/link";
import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dataOra, giorniA, giorno, numero, oggiIso, piuGiorni } from "@/lib/format";
import { AMBITO_LABEL, RUOLI_DETTAGLI, RUOLI_GESTIONE, STATO_RISERVA_LABEL, type Ambito, type Attivita, type Cliente, type Referente, type RichiestaAzienda } from "@/lib/types";
import PresaVisione from "./PresaVisione";
import SchedaCliente, { type Modifica } from "./SchedaCliente";
import { redirect } from "next/navigation";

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
type Riga = { id: string; ragione_sociale: string; comune: string | null; provincia: string | null; regione: string | null; piva: string | null; riservata_dal: string; nuovo: boolean; ambito: Ambito | null };
type Stato = { aggiornato_at: string; presa_visione_at: string | null; da_confermare: boolean; nuovi: number; totale: number };

async function VistaConsultazione({ q, regione }: { q: string; regione: string }) {
  const supabase = await createClient();
  const { data: reg } = await supabase.rpc("regolamento_da_confermare");
  if (reg) redirect("/conferma-regolamento");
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
          Aziende riservate alla gestione diretta della direzione WelfareCare: non contattarle e non organizzare eventi con loro. Consulta l&apos;elenco prima di avviare qualsiasi contatto. Se una di queste aziende ti contatta, rimandala alla direzione.
        </p>
        <p className="text-xs text-text-secondary mt-1">Stai lavorando con un&apos;azienda che non è in elenco? <Link href="/segnalazioni">Manda una richiesta di preventivo</Link>: data e ora restano registrate.</p>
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
              <span className="text-[11px] font-semibold tracking-wide text-accent-text">GESTITO DALLA DIREZIONE</span>
              {c.nuovo && <span className="tag tag-warn">nuovo</span>}
            </div>
            <div className="font-semibold text-lg leading-snug">{c.ragione_sociale}</div>
            <div className="text-sm text-text-secondary">
              {[c.comune && `${c.comune}${c.provincia ? ` (${c.provincia})` : ""}`, c.regione, c.piva && `P.IVA ${c.piva}`].filter(Boolean).join(" · ") || "—"}
            </div>
            <div className="text-sm">Riservata dal {giorno(c.riservata_dal)}</div>
            {c.ambito && <div className="text-xs text-text-secondary">Ambito: {AMBITO_LABEL[c.ambito]}</div>}
          </article>
        ))}
      </div>
      {lista.length === 0 && (
        <div className="card p-5 text-sm">
          {filtrato ? <><strong>Nessuna azienda trovata.</strong> Se un&apos;azienda non compare nella ricerca, non è riservata alla direzione.</> : "L'elenco è ancora vuoto."}
        </div>
      )}
      {lista.length > 0 && <p className="text-xs text-text-secondary">Se un&apos;azienda non compare nella ricerca, non è riservata alla direzione.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ufficio, direzione, amministratore: elenco + scheda completa
// ---------------------------------------------------------------------------
type RigaUfficio = Pick<Cliente, "id" | "ragione_sociale" | "comune" | "provincia" | "regione" | "attivo" | "cessato_il" | "stato_riserva" | "ultima_attivita" | "riservata_fino" | "pubblicato_at">;

const FILTRI = {
  riservate: "Riservate (in elenco)",
  clienti: "Clienti",
  trattative: "In trattativa",
  scadenza: "In scadenza (30 giorni)",
  scadute: "Scadute, da rinnovare o togliere",
  tolte: "Tolte dall'elenco",
  tutte: "Tutte",
} as const;
type Filtro = keyof typeof FILTRI;

async function VistaUfficio({ sp, gestisce }: { sp: Record<string, string | string[] | undefined>; gestisce: boolean }) {
  const q = pulito(sp.q);
  const stato: Filtro = (Object.keys(FILTRI) as Filtro[]).includes(String(sp.stato) as Filtro) ? (String(sp.stato) as Filtro) : "riservate";
  const pagina = Math.max(1, Number(sp.p ?? 1) || 1);
  const sel = /^[0-9a-f-]{36}$/i.test(String(sp.c ?? "")) ? String(sp.c) : null;
  const oggi = oggiIso();
  const fra30 = piuGiorni(oggi, 30);
  const supabase = await createClient();

  let query = supabase
    .from("clienti")
    .select("id, ragione_sociale, comune, provincia, regione, attivo, cessato_il, stato_riserva, ultima_attivita, riservata_fino, pubblicato_at", { count: "exact" })
    .order(stato === "scadenza" || stato === "scadute" ? "riservata_fino" : "ragione_sociale")
    .range((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA - 1);
  if (stato === "tolte") query = query.eq("attivo", false);
  else if (stato !== "tutte") query = query.eq("attivo", true);
  if (stato === "riservate" || stato === "clienti" || stato === "trattative") query = query.gte("riservata_fino", oggi);
  if (stato === "clienti") query = query.eq("stato_riserva", "cliente");
  if (stato === "trattative") query = query.eq("stato_riserva", "trattativa");
  if (stato === "scadenza") query = query.gte("riservata_fino", oggi).lte("riservata_fino", fra30);
  if (stato === "scadute") query = query.lt("riservata_fino", oggi);
  if (q) {
    const cifre = q.replace(/\D/g, "");
    const filtri = [`ragione_sociale.ilike.%${q}%`, `comune.ilike.%${q}%`, `regione.ilike.%${q}%`];
    if (cifre.length >= 4) filtri.push(`piva_norm.ilike.%${cifre}%`, `telefono.ilike.%${cifre}%`);
    query = query.or(filtri.join(","));
  }

  const [{ data, count, error }, { count: riservate }, { count: inScadenza }, { count: scadute }, scheda] = await Promise.all([
    query,
    supabase.from("clienti").select("id", { count: "exact", head: true }).eq("attivo", true).gte("riservata_fino", oggi),
    supabase.from("clienti").select("id", { count: "exact", head: true }).eq("attivo", true).gte("riservata_fino", oggi).lte("riservata_fino", fra30),
    supabase.from("clienti").select("id", { count: "exact", head: true }).eq("attivo", true).lt("riservata_fino", oggi),
    sel ? caricaScheda(sel) : Promise.resolve(null),
  ]);
  const righe = (data ?? []) as RigaUfficio[];
  const totale = count ?? 0;
  const pagine = Math.max(1, Math.ceil(totale / PER_PAGINA));
  const link = (extra: Record<string, string>) => {
    const u = new URLSearchParams({ ...(q && { q }), ...(stato !== "riservate" && { stato }), ...(pagina > 1 && { p: String(pagina) }), ...(sel && { c: sel }), ...extra });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return `/clienti?${u}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-2xl font-semibold">
          Clienti direzionali <span className="text-base font-normal text-text-secondary">· {numero(riservate)} riservate</span>
        </h1>
        {gestisce && <Link href="/nuovo" className="btn btn-primary">+ Nuovo direzionale / Import</Link>}
      </div>

      {((inScadenza ?? 0) > 0 || (scadute ?? 0) > 0) && (
        <div className="avviso avviso-warn flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <strong>Da fare:</strong>
          {(inScadenza ?? 0) > 0 && <Link href="/clienti?stato=scadenza">{numero(inScadenza)} riserve scadono entro 30 giorni</Link>}
          {(scadute ?? 0) > 0 && <Link href="/clienti?stato=scadute">{numero(scadute)} riserve scadute: rinnova con un&apos;attività o togli dall&apos;elenco</Link>}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-5">
        <section className={`card overflow-x-auto self-start xl:col-span-3 ${scheda ? "order-2 xl:order-1" : ""}`}>
          <form className="p-3.5 flex flex-wrap gap-2.5 border-b border-surface-muted">
            <label htmlFor="q" className="sr-only">Cerca</label>
            <input id="q" name="q" defaultValue={q} placeholder="Nome, P.IVA, comune, regione" className="!w-auto flex-[2_1_220px]" />
            <label htmlFor="stato" className="sr-only">Stato</label>
            <select id="stato" name="stato" defaultValue={stato} className="!w-auto flex-[1_1_180px]">
              {(Object.keys(FILTRI) as Filtro[]).map((k) => <option key={k} value={k}>{FILTRI[k]}</option>)}
            </select>
            <button className="btn">Cerca</button>
          </form>
          {error && <div className="avviso avviso-err m-3">{error.message}</div>}
          <table className="tabella">
            <thead><tr><th>Azienda</th><th>Stato</th><th>Ultima attività</th><th>Riservata fino al</th></tr></thead>
            <tbody>
              {righe.map((c) => {
                const gg = giorniA(c.riservata_fino);
                return (
                  <tr key={c.id} className={sel === c.id ? "bg-accent-bg" : ""}>
                    <td>
                      <Link href={link({ c: c.id })} className={sel === c.id ? "font-semibold" : ""} scroll={false}>{c.ragione_sociale}</Link>
                      <div className="text-xs text-text-secondary">{[c.comune && `${c.comune}${c.provincia ? ` (${c.provincia})` : ""}`, c.regione].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td>
                      {!c.attivo ? <span className="tag">tolta dall&apos;elenco</span>
                        : <span className={`tag ${c.stato_riserva === "trattativa" ? "tag-warn" : "tag-blue"}`}>{STATO_RISERVA_LABEL[c.stato_riserva]}</span>}
                    </td>
                    <td className="whitespace-nowrap">{giorno(c.ultima_attivita)}</td>
                    <td className="whitespace-nowrap">
                      {giorno(c.riservata_fino)}
                      {c.attivo && gg < 0 && <span className="tag tag-warn ml-1.5">scaduta</span>}
                      {c.attivo && gg >= 0 && gg <= 30 && <span className="tag tag-warn ml-1.5">tra {gg} gg</span>}
                    </td>
                  </tr>
                );
              })}
              {righe.length === 0 && (
                <tr><td colSpan={4} className="text-text-secondary">
                  {q || stato !== "riservate" ? "Nessuna azienda trovata." : gestisce ? <>Ancora nessuna azienda. <Link href="/nuovo">Aggiungi la prima o importa un file</Link>.</> : "Ancora nessuna azienda."}
                </td></tr>
              )}
            </tbody>
          </table>
          <p className="text-xs text-text-secondary px-3.5 pt-2 pb-3">La riserva dura 12 mesi dall&apos;ultima attività documentata. Gli incaricati vedono solo &quot;Gestito dalla direzione&quot;, senza stato né scadenza; le riserve scadute spariscono dal loro elenco.</p>
          {pagine > 1 && (
            <div className="flex items-center justify-between text-sm text-text-secondary p-3.5 border-t border-surface-muted">
              <span>{numero(totale)} aziende</span>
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
            <div className="card p-5 text-sm text-text-secondary">Seleziona un&apos;azienda per vedere la scheda, le attività documentate e la cronologia{gestisce ? ", e per modificarla" : ""}.</div>
          )}
        </div>
      </div>
    </div>
  );
}

async function caricaScheda(id: string) {
  const supabase = await createClient();
  const [{ data: cliente }, { data: referenti }, { data: modifiche }, { data: attivita }] = await Promise.all([
    supabase.from("clienti").select("*, autore:profili!clienti_created_by_fkey(nome)").eq("id", id).maybeSingle(),
    supabase.from("referenti_clienti").select("id, nome, ruolo, telefono, email").eq("cliente_id", id).order("created_at"),
    supabase.from("modifiche_clienti").select("campo, valore_vecchio, valore_nuovo, fonte, created_at, utente:profili(nome)").eq("cliente_id", id).order("created_at", { ascending: false }).limit(40),
    supabase.from("attivita_clienti").select("id, data, descrizione, file_path, file_nome, created_at, autore:profili!attivita_clienti_created_by_fkey(nome)").eq("cliente_id", id).order("data", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  if (!cliente) return null;
  const { data: richieste } = await supabase.rpc("richieste_per_azienda", { p_nome: (cliente as Cliente).ragione_sociale });
  return {
    cliente: cliente as Cliente & { updated_at: string; autore: { nome: string } | null },
    referenti: (referenti ?? []) as Referente[],
    modifiche: (modifiche ?? []) as unknown as Modifica[],
    attivita: (attivita ?? []) as unknown as Attivita[],
    richieste: (richieste ?? []) as RichiestaAzienda[],
  };
}
