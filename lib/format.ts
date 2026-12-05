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
