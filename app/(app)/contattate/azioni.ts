"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProfilo, livelloMfa } from "@/lib/auth";
import { sincronizzaEsclusioni } from "@/lib/sincronizza";

export async function sincronizzaAdesso(): Promise<{ ok: boolean; esito: string }> {
  const p = await getProfilo();
  if (!p || p.ruolo !== "admin") return { ok: false, esito: "Solo l'amministratore può farlo" };
  if ((await livelloMfa()).attuale !== "aal2") return { ok: false, esito: "Serve la doppia verifica" };
  const esito = await sincronizzaEsclusioni(createAdminClient());
  revalidatePath("/contattate");
  return { ok: !esito.startsWith("errore"), esito };
}
