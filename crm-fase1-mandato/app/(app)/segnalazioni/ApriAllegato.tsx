"use client";

import { apriAllegato } from "../clienti/SchedaCliente";

export default function ApriAllegato({ path, nome }: { path: string; nome: string | null }) {
  return (
    <button type="button" className="text-xs text-accent-text underline" onClick={() => apriAllegato(path)}>
      Allegato: {nome ?? "file"}
    </button>
  );
}
