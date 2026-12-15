const TZ = "Europe/Rome";

export function dataOra(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString("it-IT", {
    timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function data(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("it-IT", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
}

export function giornoOra(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString("it-IT", {
    timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

export function ora(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleTimeString("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

export function numero(n: number | null | undefined) {
  return (n ?? 0).toLocaleString("it-IT");
}

/** data "AAAA-MM-GG" (senza ora) in formato italiano */
export function giorno(d: string | null | undefined) {
  if (!d) return "—";
  const [a, m, g] = d.slice(0, 10).split("-");
  return `${g}/${m}/${a}`;
}

/** oggi in Italia, "AAAA-MM-GG" */
export function oggiIso() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: TZ });
}

/** P.IVA come la confronta il database: solo cifre, 11 con gli zeri iniziali */
export function normPiva(t: string | null | undefined) {
  const d = (t ?? "").replace(/\D/g, "");
  if (!d) return null;
  return d.length < 11 ? d.padStart(11, "0") : d;
}

export function messaggioErrore(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: string }).message);
  return "Errore imprevisto";
}

/** "AAAA-MM-GG" + n mesi (come il database: fine mese se il giorno non esiste) */
export function piuMesi(d: string, n: number) {
  const [a, m, g] = d.slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(g, ultimo));
  return t.toISOString().slice(0, 10);
}

/** giorni da oggi a una data "AAAA-MM-GG" (negativi se passata) */
export function giorniA(d: string) {
  const oggi = new Date(oggiIso() + "T00:00:00Z").getTime();
  return Math.round((new Date(d.slice(0, 10) + "T00:00:00Z").getTime() - oggi) / 86400000);
}

/** nome file sicuro per lo storage */
export function nomeFile(n: string) {
  const pulito = n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return (pulito || "file").slice(-120);
}

/** "AAAA-MM-GG" + n giorni */
export function piuGiorni(d: string, n: number) {
  const t = new Date(d.slice(0, 10) + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
