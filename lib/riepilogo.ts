import "server-only";

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type DatiRiepilogo = {
  risposte: { azienda: string; testo: string | null }[];
  avvisi: string[];
  ieri: { inviate: number; non_interessate: number; opposizioni: number; dubbi: number };
  esitoSync: string | null;
};

export function testoRiepilogo(d: DatiRiepilogo, url: string) {
  const r = d.risposte.length, a = d.avvisi.length;
  const oggetto = `CRM · ${r} rispost${r === 1 ? "a" : "e"} da valutare${a ? `, ${a} avvis${a === 1 ? "o" : "i"}` : ""}`;
  const breve = (t: string | null) => esc((t ?? "").replace(/\s+/g, " ").trim().slice(0, 90)) + ((t ?? "").length > 90 ? "…" : "");
  const html = `<!doctype html><html lang="it"><body style="font-family:Arial,sans-serif;color:#16232b;font-size:14px;line-height:1.5">
<p>Buongiorno, ecco cosa c'è da vedere nel CRM.</p>
${r ? `<p><strong>Risposte da valutare (${r})</strong></p><ul>${d.risposte.slice(0, 15).map((x) => `<li>${esc(x.azienda)}: «${breve(x.testo)}»</li>`).join("")}${r > 15 ? `<li>…e altre ${r - 15}</li>` : ""}</ul>` : ""}
${a ? `<p><strong>Avvisi (${a})</strong></p><ul>${d.avvisi.slice(0, 15).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
<p style="color:#526572;font-size:13px">Ieri: ${d.ieri.inviate} mail inviate · ${d.ieri.non_interessate} non interessate · ${d.ieri.opposizioni} disiscritte · ${d.ieri.dubbi} abbinamenti da verificare${d.esitoSync ? ` · esclusioni: ${esc(d.esitoSync)}` : ""}</p>
<p><a href="${esc(url)}/contattate" style="background:#0e5477;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Apri il CRM</a></p>
<p style="color:#526572;font-size:12px">Il testo completo delle risposte è solo nel CRM. Questa mail parte solo nei giorni in cui c'è qualcosa.</p>
</body></html>`;
  return { oggetto, html };
}

export async function inviaMail(a: string, oggetto: string, html: string) {
  const k = process.env.RESEND_API_KEY;
  const da = process.env.CRM_MITTENTE ?? "CRM WelfareCare <crm@welfarecare.org>";
  if (!k) throw new Error("Manca RESEND_API_KEY nelle variabili di Vercel");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${k}`, "content-type": "application/json" },
    body: JSON.stringify({ from: da, to: [a], subject: oggetto, html }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`Invio mail ${r.status}: ${(await r.text()).slice(0, 200)}`);
}
