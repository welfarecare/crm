export type Contatto = {
  id: string; email: string; nome: string | null; azienda: string | null; dominio: string | null;
  campagna_id: number | null; campagna: string | null; passo: number | null; ultimo_invio: string | null;
  stato: string; stato_at: string; ricontattabile_dal: string | null; cliente_id: string | null;
  abbinamento: string; abbinato_tipo: string | null; abbinato_nome: string | null; abbinato_cliente: string | null;
};
export type Risposta = {
  id: string; ricevuta_at: string; testo: string | null; categoria: string | null; stato: string;
  contatto: Contatto | null;
};
export type Avviso = { id: string; tipo: string; testo: string; link: string | null; created_at: string };

export const STATO_CONTATTO: Record<string, string> = {
  contattata: "Contattata",
  da_valutare: "Da valutare",
  approvata: "In trattativa",
  non_interessata: "Non interessata",
  opposizione: "Mai più (disiscritta)",
  rimbalzo: "Indirizzo inesistente",
  persona_sbagliata: "Persona sbagliata",
};
export const TIPO_ABBINATO: Record<string, string> = { direzionale: "direzionale", incaricato: "cliente di un incaricato", richiesta: "richiesta di un incaricato" };
