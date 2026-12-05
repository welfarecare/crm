import Link from "next/link";
import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { data } from "@/lib/format";
import { CATEGORIA_LABEL, type Categoria, type Contenuto, type Ruolo } from "@/lib/types";
import GestioneFormazione from "./GestioneFormazione";

export default async function FormazionePage({ searchParams }: PageProps<"/formazione">) {
  const p = await richiediProfilo();
  const sp = await searchParams;
  const supabase = await createClient();

  if (p.ruolo === "admin") {
    const [{ data: contenuti }, { data: letture }, { data: utenti }] = await Promise.all([
      supabase.from("contenuti").select("*").order("created_at", { ascending: false }),
      supabase.from("letture").select("contenuto_id, utente_id, letto_at"),
      supabase.from("profili").select("id, nome, email, ruolo, attivo").eq("attivo", true),
    ]);
    return (
      <GestioneFormazione
        contenuti={(contenuti ?? []) as Contenuto[]}
        letture={(letture ?? []) as { contenuto_id: string; utente_id: string; letto_at: string }[]}
        utenti={(utenti ?? []) as { id: string; nome: string; email: string; ruolo: Ruolo; attivo: boolean }[]}
      />
    );
  }

  const cat = String(sp.cat ?? "");
  const [{ data: contenuti }, { data: letture }] = await Promise.all([
    supabase.from("contenuti").select("*").order("pubblicato_at", { ascending: false }),
    supabase.from("letture").select("contenuto_id, letto_at").eq("utente_id", p.id),
  ]);
  const lette = new Map((letture ?? []).map((l) => [l.contenuto_id as string, l.letto_at as string]));
  const tutti = (contenuti ?? []) as Contenuto[];
  const lista = cat in CATEGORIA_LABEL ? tutti.filter((c) => c.categoria === cat) : tutti;

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold">Formazione</h1>
        <p className="text-sm text-text-secondary">Pillole, tips e materiali pubblicati dalla direzione.</p>
      </div>
      <nav aria-label="Categorie" className="flex flex-wrap gap-2">
        <Link href="/formazione" className={`tag !text-sm !px-3 !py-1.5 ${!cat ? "!bg-accent-text !text-white" : ""}`}>Tutti</Link>
        {(Object.keys(CATEGORIA_LABEL) as Categoria[]).map((k) => (
          <Link key={k} href={`/formazione?cat=${k}`} className={`tag !text-sm !px-3 !py-1.5 ${cat === k ? "!bg-accent-text !text-white" : ""}`}>{CATEGORIA_LABEL[k]}</Link>
        ))}
      </nav>
      <div className="grid gap-4 md:grid-cols-2">
        {lista.map((c) => {
          const letto = lette.get(c.id);
          return (
            <article key={c.id} className={`card p-4 flex flex-col gap-2 ${letto ? "" : "border-border-strong"}`}>
              <div className="flex gap-2 items-center">
                <span className="tag tag-blue">{CATEGORIA_LABEL[c.categoria]}</span>
                {!letto && <span className="tag tag-warn">nuovo</span>}
                <span className="ml-auto text-xs text-text-secondary">{data(c.pubblicato_at)}</span>
              </div>
              <h2 className="font-semibold text-lg leading-snug">{c.titolo}</h2>
              {c.testo && <p className="text-sm text-text-secondary line-clamp-3 whitespace-pre-line">{c.testo}</p>}
              <div className="flex items-center gap-3 mt-auto pt-1">
                <Link href={`/formazione/${c.id}`} className={`btn ${letto ? "" : "btn-primary"}`}>
                  {c.file_path ? "Apri e scarica" : c.link ? "Apri" : "Leggi"}
                </Link>
                {letto && <span className="text-xs text-text-secondary">letto il {data(letto)}</span>}
              </div>
            </article>
          );
        })}
      </div>
      {lista.length === 0 && <div className="card p-5 text-sm text-text-secondary">Ancora nessun contenuto{cat ? " in questa categoria" : ""}.</div>}
      <p className="text-xs text-text-secondary">Puoi consultare e scaricare: i contenuti li pubblica la direzione.</p>
    </div>
  );
}
