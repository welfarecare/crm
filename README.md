# WelfareCare · CRM Clienti Direzionali

Anagrafica delle aziende con **gestione direzionale** WelfareCare (ex Allegato B), divise per regione.
Serve a far sapere ad agenti e incaricati quali clienti sono gestiti dalla direzione, a formarli e a raccogliere le loro segnalazioni.
Stack: Next.js 16 + Supabase + Vercel.

## Chi vede cosa (regole nel database, non solo nelle schermate)

| Ruolo | Cosa può fare |
|---|---|
| Amministratore | Tutto, compresi utenti e Centro di controllo (con doppia verifica) |
| Direzione | Vede tutte le schede, non modifica (con doppia verifica) |
| Ufficio | Aggiunge, modifica, importa, segna "non più cliente diretto" |
| Agente / Incaricato | Solo consultazione: ragione sociale, comune, P.IVA, data. Niente telefoni, mail, referenti |

- **Ho preso visione**: agenti e incaricati confermano di aver letto l'elenco; nel Centro di controllo
  compare "da aggiornare" quando l'elenco è cambiato dopo la loro ultima conferma.
- **Non è più cliente diretto**: il cliente sparisce dalla vista agenti ma resta nello storico, con data e motivo.
- **Seguito da**: l'ufficio indica chi ha gestito ogni cliente (agenti e incaricati non lo vedono).
- **Formazione**: l'amministratore pubblica pillole, tips, documenti (max 50 MB, archivio privato) e link ai video; vede chi li ha letti.
- **Segnalazioni**: agenti e incaricati segnalano aziende interessate (con i dettagli della trattativa), informazioni o altro; l'amministratore le gestisce dal Centro di controllo e può trasformarle in cliente.
- Le password le genera e le gestisce solo l'amministratore.

## File del database (`supabase/`)

- `setup_completo.sql` — per un progetto Supabase **nuovo**
- `11_passaggio_clienti_diretti.sql` — per il progetto **già in uso** dal CRM Telemarketing (una volta sola: cancella i dati del telemarketing, tiene gli utenti; gli operatori diventano "Ufficio")
- `12_formazione_segnalazioni.sql` — aggiunge Formazione, Segnalazioni e "Seguito da" al progetto già in uso (dopo l'11; non cancella dati)
- `13_direzionali_regione.sql` — nomi "Clienti direzionali" e campo Regione (dopo il 12; non cancella dati)
- `04_primo_admin.sql` — rende amministratore il primo utente (solo progetto nuovo)

## Messa online su progetto nuovo

1. Supabase (regione Frankfurt) → SQL Editor → `setup_completo.sql` → Run.
2. Authentication → Email: disattiva **Allow new users to sign up**; password minima 12 caratteri con minuscole, maiuscole, numeri e simboli.
3. Authentication → Users → Add user (la tua email, Auto Confirm) → SQL Editor → `04_primo_admin.sql`.
4. Vercel → variabili `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Sensitive) → Deploy.
5. Backup: secret GitHub `SUPABASE_DB_URL` (stringa Session pooler) → Actions → Backup database.

## Sviluppo locale
```
cp .env.example .env.local   # e compila i valori
npm install
npm run dev
```
