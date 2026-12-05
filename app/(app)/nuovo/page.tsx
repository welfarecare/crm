import Link from "next/link";
import { richiediProfilo } from "@/lib/auth";
import NuovoCliente from "./NuovoCliente";
import ImportClienti from "./ImportClienti";

export default async function NuovoPage() {
  await richiediProfilo(["admin", "ufficio"]);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link href="/clienti" className="text-sm">← Clienti diretti</Link>
        <h1 className="text-2xl font-semibold mt-1">Aggiungi clienti diretti</h1>
      </div>
      <div className="grid gap-5 xl:grid-cols-2 items-start">
        <NuovoCliente />
        <ImportClienti />
      </div>
    </div>
  );
}
