import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dataOra, giorno } from "@/lib/format";

type Versione = { id: string; versione: string; in_vigore_dal: string; nota: string | null; file_path: string; file_nome: string | null; created_at: string };

export default async function RegolamentoPage() {
  const p = await richiediProfilo();
  const supabase = await createClient();
  const [{ data: v }, { data: c }] = await Promise.all([
    supabase.from("regolamenti").select("id, versione, in_vigore_dal, nota, file_path, file_nome, created_at").order("created_at", { ascending: false }),
    supabase.from("conferme_regolamento").select("regolamento_id, confermato_at").eq("utente_id", p.id),
  ]);
  const versioni = (v ?? []) as Versione[];
  const mie = new Map(((c ?? []) as { regolamento_id: string; confermato_at: string }[]).map((x) => [x.regolamento_id, x.confermato_at]));
  const link = new Map<string, string>();
  if (versioni.length) {
    const { data: firmati } = await supabase.storage.from("allegati").createSignedUrls(versioni.map((x) => x.file_path), 1800);
    (firmati ?? []).forEach((f, i) => { if (f.signedUrl) link.set(versioni[i].id, f.signedUrl); });
  }

  return (
    <div className="flex flex-col gap-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold">Regolamento aziendale</h1>
        <p className="text-sm text-text-secondary">Le direttive aziendali per agenti e collaboratori. La versione in alto è quella in vigore.</p>
      </div>
      {versioni.length === 0 && <div className="card p-5 text-sm text-text-secondary">Il regolamento non è ancora stato pubblicato nel CRM.</div>}
      {versioni.map((r, i) => (
        <article key={r.id} className="card p-5 flex flex-col gap-1.5">
          <div className="flex flex-wrap justify-between gap-2 items-start">
            <div>
              {i === 0 ? <span className="tag tag-blue">In vigore</span> : <span className="tag">Versione precedente</span>}
              <h2 className="font-semibold text-lg mt-1.5">Versione {r.versione}</h2>
              <div className="text-sm text-text-secondary">In vigore dal {giorno(r.in_vigore_dal)} · pubblicata il {dataOra(r.created_at)}</div>
            </div>
            {link.get(r.id) && <a className="btn" href={link.get(r.id)} target="_blank" rel="noopener noreferrer">Apri il PDF</a>}
          </div>
          {r.nota && <p className="text-sm">{r.nota}</p>}
          {(p.ruolo === "agente" || p.ruolo === "incaricato") && (
            <p className="text-sm">{mie.get(r.id) ? <>Hai confermato la lettura il {dataOra(mie.get(r.id))}.</> : <span className="text-text-secondary">Non confermata.</span>}</p>
          )}
        </article>
      ))}
    </div>
  );
}
