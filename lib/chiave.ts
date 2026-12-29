import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** confronto a tempo costante tra una chiave ricevuta e quella attesa */
export function chiaveValida(ricevuta: string | null | undefined, attesa: string | undefined) {
  if (!ricevuta || !attesa || attesa.length < 24) return false;
  const a = createHash("sha256").update(ricevuta).digest();
  const b = createHash("sha256").update(attesa).digest();
  return timingSafeEqual(a, b);
}
