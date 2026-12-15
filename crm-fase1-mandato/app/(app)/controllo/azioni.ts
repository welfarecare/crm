"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getProfilo, livelloMfa } from "@/lib/auth";
import { RUOLI_CAMPO, RUOLO_LABEL, type Ruolo } from "@/lib/types";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
function addendumValido(ruolo: Ruolo, addendum: string | null | undefined): string | null {
  if (!RUOLI_CAMPO.includes(ruolo)) return null;
  if (!addendum || !DATA.test(addendum)) return "Per agenti e incaricati indica la data di firma dell'addendum: senza addendum firmato non si danno le credenziali.";
  if (addendum > new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" })) return "La data di firma dell'addendum non può essere nel futuro.";
  return null;
}

type Esito = { ok: true; id?: string } | { ok: false; errore: string };

async function soloAdmin() {
  const p = await getProfilo();
  if (!p || p.ruolo !== "admin") throw new Error("Solo l'amministratore può farlo");
  if ((await livelloMfa()).attuale !== "aal2") throw new Error("Serve la doppia verifica: esci e rientra con il codice dal telefono");
  return p;
}

async function registra(azione: string) {
  const sb = await createClient();
  await sb.rpc("registra_attivita", { p_azione: azione });
}

export async function creaUtente(dati: { email: string; nome: string; ruolo: Ruolo; password: string; addendum?: string | null }): Promise<Esito> {
  try {
    await soloAdmin();
    const noAdd = addendumValido(dati.ruolo, dati.addendum);
    if (noAdd) return { ok: false, errore: noAdd };
    if (dati.password.length < 12) return { ok: false, errore: "La password temporanea deve avere almeno 12 caratteri." };
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email: dati.email.trim().toLowerCase(),
      password: dati.password,
      email_confirm: true,
      user_metadata: { nome: dati.nome.trim(), ruolo: dati.ruolo, ...(RUOLI_CAMPO.includes(dati.ruolo) && { addendum: dati.addendum }) },
    });
    if (error) return { ok: false, errore: error.message.includes("already") ? "Esiste già un utente con questa email." : error.message };
    await registra(`ha creato l'utente ${dati.nome.trim()} (${RUOLO_LABEL[dati.ruolo]})`);
    revalidatePath("/controllo");
    return { ok: true, id: data.user.id };
  } catch (e) {
    return { ok: false, errore: (e as Error).message };
  }
}

export async function salvaUtente(id: string, dati: { nome: string; ruolo: Ruolo; addendum: string | null }): Promise<Esito> {
  try {
    const me = await soloAdmin();
    if (id === me.id && dati.ruolo !== "admin") return { ok: false, errore: "Non puoi toglierti il ruolo di amministratore da solo." };
    const addendum = dati.addendum && DATA.test(dati.addendum) ? dati.addendum : null;
    const sb = await createClient();
    const { error } = await sb.from("profili").update({ nome: dati.nome.trim(), ruolo: dati.ruolo, addendum_firmato_il: addendum }).eq("id", id);
    if (error) return { ok: false, errore: error.message };
    await registra(`ha aggiornato i dati di ${dati.nome.trim()}${addendum ? ` (addendum firmato il ${addendum.split("-").reverse().join("/")})` : ""}`);
    revalidatePath("/controllo");
    return { ok: true };
  } catch (e) {
    return { ok: false, errore: (e as Error).message };
  }
}

export async function impostaAttivo(id: string, attivo: boolean, nome: string): Promise<Esito> {
  try {
    const me = await soloAdmin();
    if (id === me.id) return { ok: false, errore: "Non puoi disattivare te stesso." };
    const sb0 = await createClient();
    const { data: pr } = await sb0.from("profili").select("ruolo, addendum_firmato_il").eq("id", id).single();
    if (attivo && pr) {
      const noAdd = addendumValido(pr.ruolo as Ruolo, pr.addendum_firmato_il as string | null);
      if (noAdd) return { ok: false, errore: noAdd };
    }
    const admin = createAdminClient();
    const { error: eBan } = await admin.auth.admin.updateUserById(id, { ban_duration: attivo ? "none" : "876000h" });
    if (eBan) return { ok: false, errore: eBan.message };
    const sb = await createClient();
    const { error } = await sb.from("profili").update({ attivo }).eq("id", id);
    if (error) return { ok: false, errore: error.message };
    await registra(`ha ${attivo ? "riattivato" : "disattivato"} ${nome}`);
    revalidatePath("/controllo");
    return { ok: true };
  } catch (e) {
    return { ok: false, errore: (e as Error).message };
  }
}

export async function nuovaPassword(id: string, password: string, nome: string): Promise<Esito> {
  try {
    await soloAdmin();
    if (password.length < 12) return { ok: false, errore: "Almeno 12 caratteri." };
    const { error } = await createAdminClient().auth.admin.updateUserById(id, { password });
    if (error) return { ok: false, errore: error.message };
    await registra(`ha impostato una nuova password per ${nome}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, errore: (e as Error).message };
  }
}

export async function azzeraDoppiaVerifica(id: string, nome: string): Promise<Esito> {
  try {
    await soloAdmin();
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id });
    if (error) return { ok: false, errore: error.message };
    for (const f of data.factors) {
      const { error: e } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: id });
      if (e) return { ok: false, errore: e.message };
    }
    await registra(`ha azzerato la doppia verifica di ${nome}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, errore: (e as Error).message };
  }
}
