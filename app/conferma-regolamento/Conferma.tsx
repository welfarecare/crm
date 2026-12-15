"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";

export default function Conferma({ id, versione }: { id: string; versione: string }) {
  const router = useRouter();
  const [letto, setLetto] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function conferma() {
    setErr(null);
    start(async () => {
      const sb = createClient();
      const { error } = await sb.rpc("conferma_regolamento", { p_id: id });
      if (error) return setErr(error.message);
      router.replace("/clienti");
      router.refresh();
    });
  }
  async function esci() {
    await createClient().auth.signOut();
    router.replace("/login");
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex gap-2.5 items-start text-sm">
        <input type="checkbox" className="mt-1" checked={letto} onChange={(e) => setLetto(e.target.checked)} />
        <span>Dichiaro di aver ricevuto e letto il Regolamento aziendale versione {versione}.</span>
      </label>
      {err && <div className="avviso avviso-err text-sm">{err}</div>}
      <div className="flex gap-2 flex-wrap">
        <button className="btn btn-primary" disabled={!letto || pending} onClick={conferma}>Confermo e continuo</button>
        <button className="btn" onClick={esci} disabled={pending}>Esci</button>
      </div>
    </div>
  );
}
