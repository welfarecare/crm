import Link from "next/link";
import { richiediProfilo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Segnalazione } from "@/lib/types";
import NuovoCliente from "./NuovoCliente";
import ImportClienti from "./ImportClienti";

export default async function NuovoPage({ searchParams }: PageProps<"/nuovo">) {
  const p = await richiediProfilo(["admin", "ufficio"]);
  const sp = await searchParams;
  let da: Segnalazione | null = null;
  const id = String(sp.segnalazione ?? "");
  if (p.ruolo === "admin" && /^[0-9a-f-]{36}$/i.test(id)) {
    const supabase = await createClient();
    const { data } = await supabase.from("segnalazioni").select("*").eq("id", id).maybeSingle();
    da = (data as Segnalazione | null) ?? null;
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link href={da ? "/controllo" : "/clienti"} className="text-sm">← {da ? "Centro di controllo" : "Clienti direzionali"}</Link>
        <h1 className="text-2xl font-semibold mt-1">Aggiungi clienti direzionali</h1>
        <p className="text-sm text-text-secondary max-w-3xl">Inserisci solo clienti o trattative con una traccia scritta (contratto, offerta, incontro, mail). Prima di pubblicare verifica anche in Wondel che l&apos;azienda non abbia adesioni di un incaricato negli ultimi 12 mesi.</p>
      </div>
      {da && <div className="avviso avviso-ok text-sm">Modulo compilato dalla segnalazione di {da.azienda ?? "un'azienda"}: controlla i dati e salva. La segnalazione verrà chiusa.</div>}
      <div className="grid gap-5 xl:grid-cols-2 items-start">
        <NuovoCliente da={da} />
        {!da && <ImportClienti />}
      </div>
    </div>
  );
}
