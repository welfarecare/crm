"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";

export default function PresaVisione() {
  const router = useRouter();
  const [errore, setErrore] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function conferma() {
    start(async () => {
      const { error } = await createClient().rpc("prendi_visione");
      if (error) return setErrore(error.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button className="btn btn-primary" onClick={conferma} disabled={pending}>Ho preso visione</button>
      {errore && <span className="text-xs text-danger-text">{errore}</span>}
    </div>
  );
}
