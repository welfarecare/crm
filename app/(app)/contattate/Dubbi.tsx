"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { TIPO_ABBINATO, type Contatto } from "./tipi";

export default function Dubbi({ righe }: { righe: Contatto[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  if (!righe.length) return <div className="card p-6 text-center text-text-secondary">Nessun abbinamento da verificare.</div>;
  const scegli = (id: string, stessa: boolean) => start(async () => {
    const { error } = await createClient().rpc("sl_risolvi_abbinamento", { p_contatto: id, p_stessa: stessa });
    if (error) return setErr(error.message);
    router.refresh();
  });
  return (
    <div className="card overflow-x-auto">
      <p className="p-4 pb-2 text-sm text-text-secondary">Il CRM non è sicuro che si tratti della stessa azienda. Finché non scegli, il contatto resta escluso dalle mail per prudenza.</p>
      {err && <p className="px-4 text-sm text-[#b42318]" role="alert">{err}</p>}
      <table className="tabella">
        <thead><tr><th>Da Smartlead</th><th>Nel CRM</th><th>Scelta</th></tr></thead>
        <tbody>
          {righe.map((c) => (
            <tr key={c.id}>
              <td><div className="font-medium">{c.azienda ?? "—"}</div><div className="text-xs text-text-secondary">{c.email}</div></td>
              <td>{c.abbinato_nome}<div className="text-xs text-text-secondary">{TIPO_ABBINATO[c.abbinato_tipo ?? ""] ?? ""} · nome simile, dominio diverso o mancante</div></td>
              <td className="whitespace-nowrap">
                <button className="btn btn-sm" disabled={pending} onClick={() => scegli(c.id, true)}>È la stessa</button>{" "}
                <button className="btn btn-sm" disabled={pending} onClick={() => scegli(c.id, false)}>Sono diverse</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="p-4 pt-2 text-xs text-text-secondary">“È la stessa”: resta esclusa dalle mail. “Sono diverse”: torna contattabile.</p>
    </div>
  );
}
