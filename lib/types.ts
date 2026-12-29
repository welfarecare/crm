export type Ruolo = "admin" | "direzione" | "ufficio" | "agente" | "incaricato";

export type Profilo = {
  id: string;
  email: string;
  nome: string;
  ruolo: Ruolo;
  attivo: boolean;
  zona: string | null;
  addendum_firmato_il: string | null;
};

export const RUOLO_LABEL: Record<Ruolo, string> = {
  admin: "Amministratore",
  direzione: "Direzione",
  ufficio: "Ufficio",
  agente: "Agente",
  incaricato: "Incaricato",
};

export const RUOLO_COSA_FA: Record<Ruolo, string> = {
  admin: "Tutto, utenti compresi",
  direzione: "Vede tutto, non modifica",
  ufficio: "Aggiunge, modifica, importa",
  agente: "Solo consultazione",
  incaricato: "Solo consultazione",
};

/** ruoli che vedono la scheda completa (telefoni, mail, referenti, chi lo segue) */
export const RUOLI_DETTAGLI: Ruolo[] = ["admin", "direzione", "ufficio"];
/** ruoli che possono aggiungere e modificare clienti */
export const RUOLI_GESTIONE: Ruolo[] = ["admin", "ufficio"];

export type Cliente = {
  id: string;
  ragione_sociale: string;
  piva: string | null;
  indirizzo: string | null;
  comune: string | null;
  provincia: string | null;
  regione: string | null;
  cap: string | null;
  telefono: string | null;
  email: string | null;
  sito: string | null;
  dominio?: string | null;
  note: string | null;
  diretto_dal: string;
  attivo: boolean;
  cessato_il: string | null;
  cessato_motivo: string | null;
  created_at: string;
  stato_riserva: StatoRiserva;
  ultima_attivita: string;
  riservata_fino: string;
  pubblicato_at: string;
  ambito: Ambito | null;
};

export type StatoRiserva = "cliente" | "trattativa";
export const STATO_RISERVA_LABEL: Record<StatoRiserva, string> = { cliente: "Cliente", trattativa: "In trattativa" };
export type Ambito = "nazionale" | "locale";
export const AMBITO_LABEL: Record<Ambito, string> = {
  nazionale: "Eventi aziendali e accordi nazionali",
  locale: "Sponsorizzazione locale di eventi pubblici consentita",
};
/** mesi di riserva dall'ultima attività documentata */
export const MESI_RISERVA = 12;

export type Attivita = { id: string; data: string; descrizione: string; file_path: string | null; file_nome: string | null; created_at: string; autore: { nome: string } | null };
export type RichiestaAzienda = { id: string; created_at: string; autore: string; azienda: string; tipo: TipoSegnalazione; stato: StatoSegnalazione; gia_riservata: boolean; ultima_attivita: string };

export type Referente = { id: string; nome: string; ruolo: string | null; telefono: string | null; email: string | null };

export const CAMPO_LABEL: Record<string, string> = {
  ragione_sociale: "ragione sociale",
  piva: "P.IVA",
  indirizzo: "indirizzo",
  comune: "comune",
  provincia: "provincia",
  regione: "regione",
  cap: "CAP",
  telefono: "telefono",
  email: "mail",
  sito: "sito",
  dominio: "dominio web",
  note: "note",
  diretto_dal: "cliente dal",
  attivo: "stato",
  cessato_il: "data cessazione",
  cessato_motivo: "motivo cessazione",
  stato_riserva: "stato (cliente / in trattativa)",
  ultima_attivita: "ultima attività",
  ambito: "ambito",
  pubblicato_at: "data di pubblicazione",
};

/** ruoli "sul campo": consultano, leggono la formazione, mandano segnalazioni */
export const RUOLI_CAMPO: Ruolo[] = ["agente", "incaricato"];

export type Categoria = "pillola" | "tips" | "documento" | "formazione" | "avviso";
export const CATEGORIA_LABEL: Record<Categoria, string> = {
  pillola: "Pillola",
  tips: "Tips",
  documento: "Documento",
  formazione: "Formazione",
  avviso: "Avviso",
};

export type Destinatari = "campo" | "agenti" | "incaricati" | "tutti";
export const DESTINATARI_LABEL: Record<Destinatari, string> = {
  campo: "Agenti e incaricati",
  agenti: "Solo agenti",
  incaricati: "Solo incaricati",
  tutti: "Tutti, ufficio e direzione compresi",
};

/** a quali ruoli arriva un contenuto */
export function destinatariDi(d: Destinatari): Ruolo[] {
  if (d === "agenti") return ["agente"];
  if (d === "incaricati") return ["incaricato"];
  if (d === "tutti") return ["direzione", "ufficio", "agente", "incaricato"];
  return ["agente", "incaricato"];
}

export type Contenuto = {
  id: string;
  titolo: string;
  categoria: Categoria;
  testo: string | null;
  link: string | null;
  file_path: string | null;
  file_nome: string | null;
  file_byte: number | null;
  destinatari: Destinatari;
  pubblicato: boolean;
  pubblicato_at: string | null;
  archiviato: boolean;
  created_at: string;
};

export type TipoSegnalazione = "trattativa" | "informazione" | "altro";
export const TIPO_SEGNALAZIONE_LABEL: Record<TipoSegnalazione, string> = {
  trattativa: "Richiesta preventivo – evento aziendale",
  informazione: "Informazione su un'azienda",
  altro: "Altro",
};
export type StatoSegnalazione = "nuova" | "in_carico" | "preventivo_inviato" | "accettato" | "non_andato" | "chiusa";
export const STATO_SEGNALAZIONE_LABEL: Record<StatoSegnalazione, string> = {
  nuova: "Inviata",
  in_carico: "Presa in carico",
  preventivo_inviato: "Preventivo inviato",
  accettato: "Accettato",
  non_andato: "Non andato a buon fine",
  chiusa: "Chiusa",
};
/** stati in cui la richiesta è ancora aperta (decade dopo 12 mesi senza passaggi) */
export const STATI_APERTI: StatoSegnalazione[] = ["nuova", "in_carico", "preventivo_inviato"];
export type Passaggio = { segnalazione_id: string; stato: StatoSegnalazione; nota: string | null; created_at: string };

export type Segnalazione = {
  id: string;
  utente_id: string;
  tipo: TipoSegnalazione;
  azienda: string | null;
  comune: string | null;
  dipendenti: number | null;
  referente: string | null;
  contatto: string | null;
  evento: string | null;
  periodo: string | null;
  testo: string;
  stato: StatoSegnalazione;
  risposta: string | null;
  cliente_id: string | null;
  created_at: string;
  data_contatto: string | null;
  file_path: string | null;
  file_nome: string | null;
  gia_riservata: boolean;
  ultima_attivita: string;
};
