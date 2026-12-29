import Sidebar from "@/components/Sidebar";
import { redirect } from "next/navigation";
import { richiediProfilo, serveVerifica } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RUOLI_CAMPO, RUOLI_GESTIONE, RUOLO_LABEL } from "@/lib/types";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const p = await richiediProfilo();
  if (await serveVerifica(p)) redirect("/sicurezza");
  const supabase = await createClient();
  const campo = RUOLI_CAMPO.includes(p.ruolo);
  if (campo) {
    const { data: reg } = await supabase.rpc("regolamento_da_confermare");
    if (reg) redirect("/conferma-regolamento");
  }

  // numeretti nel menu: contenuti non letti (campo), segnalazioni nuove (amministratore)
  const [daLeggere, nuove, smartlead] = await Promise.all([
    campo
      ? Promise.all([
          supabase.from("contenuti").select("id"),
          supabase.from("letture").select("contenuto_id").eq("utente_id", p.id),
        ]).then(([c, l]) => {
          const letti = new Set((l.data ?? []).map((x) => x.contenuto_id as string));
          return (c.data ?? []).filter((x) => !letti.has(x.id as string)).length;
        })
      : Promise.resolve(0),
    p.ruolo === "admin"
      ? supabase.from("segnalazioni").select("id", { count: "exact", head: true }).eq("stato", "nuova").then((r) => r.count ?? 0)
      : Promise.resolve(0),
    p.ruolo === "admin"
      ? Promise.all([
          supabase.from("sl_risposte").select("id", { count: "exact", head: true }).eq("stato", "da_valutare"),
          supabase.from("avvisi").select("id", { count: "exact", head: true }).eq("letto", false),
        ]).then(([r, a]) => (r.count ?? 0) + (a.count ?? 0))
      : Promise.resolve(0),
  ]);

  const voci: { href: string; label: string; badge?: number }[] = [{ href: "/clienti", label: "Clienti direzionali" }];
  if (RUOLI_GESTIONE.includes(p.ruolo)) voci.push({ href: "/nuovo", label: "Nuovo direzionale / Import" });
  if (p.ruolo === "admin") voci.push({ href: "/contattate", label: "Contattate (Smartlead)", badge: smartlead });
  voci.push({ href: "/formazione", label: "Formazione", badge: daLeggere });
  if (campo) voci.push({ href: "/segnalazioni", label: "Richieste e segnalazioni" });
  voci.push({ href: "/regolamento", label: "Regolamento" });
  if (p.ruolo === "admin") voci.push({ href: "/controllo", label: "Centro di controllo", badge: nuove });

  return (
    <div className="md:flex min-h-screen">
      <Sidebar voci={voci} nome={p.nome} ruolo={RUOLO_LABEL[p.ruolo]} />
      <main className="flex-1 min-w-0 p-4 md:p-8">{children}</main>
    </div>
  );
}
