import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** confronto a tempo costante tra una chiave ricevuta e quella attesa */
export function chiaveValida(ricevuta: string | null | undefined, attesa: string | undefined) {
  if (!ricevuta || !attesa || attesa.length < 24) return false;
  const a = createHash("sha256").update(ricevuta).digest();
  const b = createHash("sha256").update(attesa).digest();
  return timingSafeEqual(a, b);
}

/** stato della chiave attesa, senza mai rivelarne il valore */
export function statoChiave(attesa: string | undefined) {
  if (!attesa) return "mancante";
  if (attesa.trim() !== attesa) return "con spazi all'inizio o alla fine";
  if (attesa.length < 24) return "troppo corta (servono almeno 24 caratteri)";
  return "ok";
}
