import Link from "next/link";
import { notFound } from "next/navigation";
import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { data } from "@/lib/format";
import { CATEGORIA_LABEL, type Contenuto } from "@/lib/types";

export default async function ContenutoPage({ params }: PageProps<"/formazione/[id]">) {
  const p = await richiediProfilo();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: riga } = await supabase.from("contenuti").select("*").eq("id", id).maybeSingle();
  if (!riga) notFound();
  const c = riga as Contenuto;

  if (p.ruolo !== "admin") await supabase.rpc("segna_letto", { p_contenuto: c.id });
  // link al file valido 5 minuti, generato solo per chi può vederlo (regole del database)
  const file = c.file_path ? (await supabase.storage.from("formazione").createSignedUrl(c.file_path, 300, { download: c.file_nome ?? true })).data?.signedUrl : null;
  const video = c.link && /youtube\.com|youtu\.be|drive\.google|vimeo/i.test(c.link);

  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <Link href="/formazione" className="text-sm">← Formazione</Link>
      <article className="card p-6 flex flex-col gap-3">
        <div className="flex gap-2 items-center">
          <span className="tag tag-blue">{CATEGORIA_LABEL[c.categoria]}</span>
          {!c.pubblicato && <span className="tag tag-warn">bozza</span>}
          {c.archiviato && <span className="tag">archiviato</span>}
          <span className="ml-auto text-xs text-text-secondary">{data(c.pubblicato_at ?? c.created_at)}</span>
        </div>
        <h1 className="text-2xl font-semibold">{c.titolo}</h1>
        {c.testo && <div className="text-[15px] leading-relaxed whitespace-pre-line">{c.testo}</div>}
        {(file || c.link) && (
          <div className="flex flex-wrap gap-2 pt-2">
            {file && <a href={file} className="btn btn-primary">Scarica {c.file_nome ?? "il file"}{c.file_byte ? ` (${(c.file_byte / 1024 / 1024).toFixed(1)} MB)` : ""}</a>}
            {c.link && <a href={c.link} target="_blank" rel="noopener noreferrer" className="btn">{video ? "Guarda il video" : "Apri il link"} ↗</a>}
          </div>
        )}
        {c.file_path && !file && <div className="avviso avviso-err text-sm">Il file non è disponibile. Avvisa la direzione.</div>}
      </article>
    </div>
  );
}
