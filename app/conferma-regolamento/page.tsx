import { redirect } from "next/navigation";
import { richiediProfilo, serveVerifica } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { giorno } from "@/lib/format";
import Conferma from "./Conferma";

type Da = { id: string; versione: string; in_vigore_dal: string; nota: string | null; file_path: string; file_nome: string | null };

export default async function ConfermaRegolamentoPage() {
  const p = await richiediProfilo();
  if (await serveVerifica(p)) redirect("/sicurezza");
  const supabase = await createClient();
  const { data } = await supabase.rpc("regolamento_da_confermare");
  const r = data as Da | null;
  if (!r) redirect("/clienti");
  const { data: firmato } = await supabase.storage.from("allegati").createSignedUrl(r.file_path, 1800);

  return (
    <main className="min-h-screen flex items-center justify-center p-4 md:p-10">
      <section className="card w-full max-w-2xl p-6 md:p-8 flex flex-col gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={40} height={40} />
        <h1 className="text-2xl font-semibold">Prima di continuare: Regolamento aziendale</h1>
        <p className="text-sm text-text-secondary">
          Ciao {p.nome || "!"}. È disponibile il Regolamento aziendale <strong>versione {r.versione}</strong>, in vigore dal {giorno(r.in_vigore_dal)}. Leggilo prima di usare il CRM: contiene le direttive aziendali per agenti e collaboratori.
        </p>
        <div className="avviso avviso-ok flex flex-wrap justify-between items-center gap-3">
          <span><strong>{r.file_nome ?? "Regolamento.pdf"}</strong></span>
          {firmato?.signedUrl ? <a className="btn" href={firmato.signedUrl} target="_blank" rel="noopener noreferrer">Apri il PDF</a> : <span className="text-sm">PDF non disponibile: avvisa la direzione.</span>}
        </div>
        {r.nota && <p className="text-sm"><span className="text-text-secondary">Cosa cambia: </span>{r.nota}</p>}
        <Conferma id={r.id} versione={r.versione} />
        <p className="text-xs text-text-secondary">Il CRM registra data e ora della conferma. Finché non confermi, le altre sezioni del CRM non sono accessibili.</p>
      </section>
    </main>
  );
}
