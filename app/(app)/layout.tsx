import Sidebar from "@/components/Sidebar";
import { redirect } from "next/navigation";
import { richiediProfilo, serveVerifica } from "@/lib/auth";
import { RUOLI_GESTIONE, RUOLO_LABEL } from "@/lib/types";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const p = await richiediProfilo();
  if (await serveVerifica(p)) redirect("/sicurezza");

  const voci: { href: string; label: string }[] = [{ href: "/clienti", label: "Clienti diretti" }];
  if (RUOLI_GESTIONE.includes(p.ruolo)) voci.push({ href: "/nuovo", label: "Nuovo cliente / Import" });
  if (p.ruolo === "admin") voci.push({ href: "/controllo", label: "Centro di controllo" });

  return (
    <div className="md:flex min-h-screen">
      <Sidebar voci={voci} nome={p.nome} ruolo={RUOLO_LABEL[p.ruolo]} />
      <main className="flex-1 min-w-0 p-4 md:p-8">{children}</main>
    </div>
  );
}
