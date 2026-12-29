"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { dataOra } from "@/lib/format";
import type { Avviso } from "./tipi";

export default function Avvisi({ avvisi }: { avvisi: Avviso[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!avvisi.length) return null;
  const letto = (ids: string[]) => start(async () => {
    await createClient().from("avvisi").update({ letto: true }).in("id", ids);
    router.refresh();
  });
  return (
    <div className="card p-3 mb-4 border-l-4 !border-l-[#d9a400] bg-[#fffdf6]">
      <div className="flex items-center justify-between gap-2 mb-1">
        <strong className="text-sm">{avvisi.length === 1 ? "1 avviso" : `${avvisi.length} avvisi`}</strong>
        {avvisi.length > 1 && <button className="btn btn-sm" disabled={pending} onClick={() => letto(avvisi.map((a) => a.id))}>Segna tutti come letti</button>}
      </div>
      <ul className="space-y-1.5">
        {avvisi.map((a) => (
          <li key={a.id} className="text-sm flex flex-wrap items-baseline gap-x-2">
            <span className="text-xs text-text-secondary">{dataOra(a.created_at)}</span>
            <span>{a.testo}</span>
            {a.link && <Link href={a.link} className="text-xs">Apri</Link>}
            <button className="text-xs underline text-text-secondary" disabled={pending} onClick={() => letto([a.id])}>Letto</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
