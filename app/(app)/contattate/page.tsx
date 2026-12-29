import Link from "next/link";
import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dataOra, giorno, numero, oggiIso } from "@/lib/format";
import Avvisi from "./Avvisi";
import Dubbi from "./Dubbi";
import Esclusioni from "./Esclusioni";
import Valutare from "./Valutare";
import { STATO_CONTATTO, TIPO_ABBINATO, type Avviso, type Contatto, type Risposta } from "./tipi";

const VISTE = ["valutare", "contattate", "dubbi", "esclusioni"] as const;
type Vista = (typeof VISTE)[number];
const PER_PAGINA = 100;
const FERMI = ["non_interessata", "opposizione", "rimbalzo", "persona_sbagliata"];

export default async function ContattatePage({ searchParams }: PageProps<"/contattate">) {
  await richiediProfilo(["admin"]);
  const sp = await searchParams;
  const v: Vista = VISTE.includes(sp.v as Vista) ? (sp.v as Vista) : "valutare";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const camp = typeof sp.camp === "string" && /^\d+$/.test(sp.camp) ? Number(sp.camp) : null;
  const pagina = Math.max(1, Number(sp.p) || 1);
  const sb = await createClient();
  const oggi = oggiIso();

  const conta = (f: (x: ReturnType<typeof base>) => ReturnType<typeof base>) => f(base()).then((r) => r.count ?? 0);
  function base() { return sb.from("sl_contatti").select("id", { count: "exact", head: true }); }

  const [nValutare, nContattate, nDubbi, nFermi, { data: avvisi }, { data: stato }, { data: campagne }] = await Promise.all([
    sb.from("sl_risposte").select("id", { count: "exact", head: true }).eq("stato", "da_valutare").then((r) => r.count ?? 0),
    conta((x) => x),
    conta((x) => x.eq("abbinamento", "dubbio")),
    conta((x) => x.in("stato", FERMI)),
    sb.from("avvisi").select("id, tipo, testo, link, created_at").eq("letto", false).order("created_at", { ascending: false }).limit(50),
    sb.from("sl_stato").select("ultimo_sync, esito_sync, ultimo_evento, ultimo_riepilogo, esito_riepilogo").eq("id", 1).maybeSingle(),
    sb.from("sl_contatti").select("campagna_id, campagna").not("campagna_id", "is", null).limit(1000),
  ]);
  const elencoCampagne = [...new Map((campagne ?? []).map((c) => [c.campagna_id as number, (c.campagna as string) ?? String(c.campagna_id)])).entries()];

  let contenuto: React.ReactNode = null;
  if (v === "valutare") {
    const { data } = await sb.from("sl_risposte").select("id, ricevuta_at, testo, categoria, stato, contatto:sl_contatti(*)")
      .eq("stato", "da_valutare").order("ricevuta_at", { ascending: true }).limit(100);
    contenuto = <Valutare risposte={(data ?? []) as unknown as Risposta[]} />;
  } else if (v === "dubbi") {
    const { data } = await sb.from("sl_contatti").select("*").eq("abbinamento", "dubbio").order("azienda").limit(500);
    contenuto = <Dubbi righe={(data ?? []) as Contatto[]} />;
  } else if (v === "esclusioni") {
    const [{ data: fermi }, { data: incaricati }, opp, pausa, ric] = await Promise.all([
      sb.from("sl_contatti").select("*").in("stato", FERMI).order("stato_at", { ascending: false }).limit(500),
      sb.from("esclusioni_incaricati").select("id, azienda, dominio, incaricato, nota").order("azienda"),
      conta((x) => x.eq("stato", "opposizione")),
      conta((x) => x.eq("stato", "non_interessata").gt("ricontattabile_dal", oggi)),
      conta((x) => x.eq("stato", "non_interessata").lte("ricontattabile_dal", oggi)),
    ]);
    contenuto = <Esclusioni fermi={(fermi ?? []) as Contatto[]} incaricati={incaricati ?? []} conteggi={{ opposizione: opp, pausa, ricontattabili: ric }} stato={stato} />;
  } else {
    let query = sb.from("sl_contatti").select("*", { count: "exact" });
    if (q) {
      const s = q.replace(/[%_,().*\\]/g, " ").trim();
      if (s) query = query.or(`azienda.ilike.%${s}%,email.ilike.%${s}%,dominio.ilike.%${s}%`);
    }
    if (camp) query = query.eq("campagna_id", camp);
    const { data, count } = await query.order("ultimo_invio", { ascending: false, nullsFirst: false }).range((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA - 1);
    const righe = (data ?? []) as Contatto[];
    const pagine = Math.max(1, Math.ceil((count ?? 0) / PER_PAGINA));
    const link = (p: number) => `/contattate?v=contattate${q ? `&q=${encodeURIComponent(q)}` : ""}${camp ? `&camp=${camp}` : ""}&p=${p}`;
    contenuto = (
      <div className="card overflow-x-auto">
        <form className="flex flex-wrap gap-2 p-4 pb-3" action="/contattate">
          <input type="hidden" name="v" value="contattate" />
          <label className="sr-only" htmlFor="q">Cerca</label>
          <input id="q" name="q" defaultValue={q} placeholder="Cerca azienda, mail o dominio" className="!min-h-9 w-64" />
          <label className="sr-only" htmlFor="camp">Campagna</label>
          <select id="camp" name="camp" defaultValue={camp ?? ""} className="!min-h-9">
            <option value="">Tutte le campagne</option>
            {elencoCampagne.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
          <button className="btn btn-sm">Cerca</button>
          {(q || camp) && <Link className="btn btn-sm" href="/contattate?v=contattate">Tutte</Link>}
        </form>
        <table className="tabella">
          <thead><tr><th>Azienda</th><th>Contatto</th><th>Campagna</th><th>Ultima mail</th><th>Stato</th></tr></thead>
          <tbody>
            {righe.map((c) => (
              <tr key={c.id}>
                <td><div className="font-medium">{c.azienda ?? "—"}</div><div className="text-xs text-text-secondary">{c.dominio ?? ""}</div></td>
                <td className="text-sm">{c.nome ?? ""}<div className="text-xs text-text-secondary">{c.email}</div></td>
                <td className="text-sm">{c.campagna ?? "—"}</td>
                <td className="text-sm whitespace-nowrap">{c.ultimo_invio ? `${giorno(c.ultimo_invio.slice(0, 10))}${c.passo ? ` · mail ${c.passo}` : ""}` : "—"}</td>
                <td className="text-sm">
                  {c.abbinamento === "sicuro" && c.abbinato_nome && c.stato !== "approvata"
                    ? <span className="tag">Esclusa: {TIPO_ABBINATO[c.abbinato_tipo ?? ""]} ({c.abbinato_nome})</span>
                    : <span className={`tag ${c.stato === "da_valutare" ? "tag-warn" : c.stato === "approvata" ? "tag-blue" : ""}`}>{STATO_CONTATTO[c.stato]}</span>}
                  {c.stato === "non_interessata" && c.ricontattabile_dal && <div className="text-xs text-text-secondary">ricontattabile dal {giorno(c.ricontattabile_dal)}</div>}
                  {c.abbinamento === "dubbio" && <div className="text-xs"><Link href="/contattate?v=dubbi">abbinamento da verificare</Link></div>}
                  {c.cliente_id && <div className="text-xs"><Link href={`/clienti?stato=tutti&c=${c.cliente_id}`}>→ scheda</Link></div>}
                </td>
              </tr>
            ))}
            {!righe.length && <tr><td colSpan={5} className="text-center text-text-secondary py-6">{q || camp ? "Nessun contatto trovato." : "Ancora nessun contatto: arrivano da Smartlead quando parte la campagna."}</td></tr>}
          </tbody>
        </table>
        {pagine > 1 && (
          <div className="flex items-center gap-2 p-3 text-sm">
            {pagina > 1 && <Link className="btn btn-sm" href={link(pagina - 1)}>← Precedenti</Link>}
            <span>Pagina {pagina} di {pagine}</span>
            {pagina < pagine && <Link className="btn btn-sm" href={link(pagina + 1)}>Successive →</Link>}
          </div>
        )}
      </div>
    );
  }

  const tab = (id: Vista, label: string, n: number) => (
    <Link key={id} href={`/contattate?v=${id}`} className={`btn btn-sm ${v === id ? "btn-dark" : ""}`} aria-current={v === id ? "page" : undefined}>
      {label}{id !== "esclusioni" || n ? ` (${numero(n)})` : ""}
    </Link>
  );

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl font-semibold">Contattate da Smartlead</h1>
      <p className="text-sm text-text-secondary mt-1 mb-4">
        Visibili solo a te · nessuna riserva finché non approvi. Ultimo evento ricevuto: {stato?.ultimo_evento ? dataOra(stato.ultimo_evento) : "nessuno"}
        {stato?.ultimo_riepilogo && <> · ultima mail del mattino: {dataOra(stato.ultimo_riepilogo)} ({stato.esito_riepilogo})</>}
      </p>
      <Avvisi avvisi={(avvisi ?? []) as Avviso[]} />
      <nav className="flex flex-wrap gap-2 mb-4" aria-label="Viste">
        {tab("valutare", "Da valutare", nValutare)}
        {tab("contattate", "Contattate", nContattate)}
        {tab("dubbi", "Abbinamenti dubbi", nDubbi)}
        {tab("esclusioni", "Non ricontattare ed esclusioni", nFermi)}
      </nav>
      {contenuto}
    </div>
  );
}
