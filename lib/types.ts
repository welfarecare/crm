export type Ruolo = "admin" | "direzione" | "ufficio" | "agente" | "incaricato";

export type Profilo = {
  id: string;
  email: string;
  nome: string;
  ruolo: Ruolo;
  attivo: boolean;
  zona: string | null;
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
  note: string | null;
  diretto_dal: string;
  attivo: boolean;
  cessato_il: string | null;
  cessato_motivo: string | null;
  created_at: string;
};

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
  note: "note",
  diretto_dal: "cliente dal",
  attivo: "stato",
  cessato_il: "data cessazione",
  cessato_motivo: "motivo cessazione",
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
  trattativa: "Azienda interessata a un evento aziendale",
  informazione: "Informazione su un'azienda",
  altro: "Altro",
};
export type StatoSegnalazione = "nuova" | "in_carico" | "chiusa";
export const STATO_SEGNALAZIONE_LABEL: Record<StatoSegnalazione, string> = {
  nuova: "Inviata",
  in_carico: "Presa in carico",
  chiusa: "Chiusa",
};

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
};
