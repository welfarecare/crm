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

/** ruoli che vedono la scheda completa (telefoni, mail, referenti) */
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
  cap: "CAP",
  telefono: "telefono",
  email: "mail",
  sito: "sito",
  note: "note",
  diretto_dal: "cliente diretto dal",
  attivo: "stato",
  cessato_il: "data cessazione",
  cessato_motivo: "motivo cessazione",
};
