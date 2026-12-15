-- =====================================================================
-- WelfareCare · aggiornamento "Fase 1 – mandato"
--   · riserva direzionale: Cliente / In trattativa, 12 mesi dall'ultima
--     attività documentata, data di pubblicazione non modificabile
--   · attività documentate (con allegato), richieste di preventivo
--     degli incaricati con passaggi e decadenza a 12 mesi
--   · regolamento aziendale (PDF a versioni) da confermare
--   · addendum firmato obbligatorio per attivare agenti e incaricati
-- Da eseguire UNA VOLTA sul progetto Supabase già in uso, DOPO l'11, 12, 13 e 14:
-- SQL Editor → New query → incolla tutto il file → Run.
-- Non cancella nessun dato. Si può rieseguire.
-- =====================================================================

create or replace function private.oggi() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Rome')::date $$;

-- ---------------------------------------------------------------------
-- 1. Clienti direzionali: stato, ultima attività, scadenza, pubblicazione
-- ---------------------------------------------------------------------
alter table clienti add column if not exists stato_riserva text not null default 'cliente';
alter table clienti drop constraint if exists clienti_stato_riserva_check;
alter table clienti add constraint clienti_stato_riserva_check check (stato_riserva in ('cliente', 'trattativa'));

alter table clienti add column if not exists ultima_attivita date;
update clienti set ultima_attivita = diretto_dal where ultima_attivita is null;
alter table clienti alter column ultima_attivita set default ((now() at time zone 'Europe/Rome')::date);
alter table clienti alter column ultima_attivita set not null;
alter table clienti add column if not exists riservata_fino date
  generated always as ((ultima_attivita + interval '12 months')::date) stored;

alter table clienti add column if not exists pubblicato_at timestamptz;
update clienti set pubblicato_at = created_at where pubblicato_at is null;
alter table clienti alter column pubblicato_at set default now();
alter table clienti alter column pubblicato_at set not null;

alter table clienti add column if not exists ambito text;
alter table clienti drop constraint if exists clienti_ambito_check;
alter table clienti add constraint clienti_ambito_check check (ambito is null or ambito in ('nazionale', 'locale'));

-- cronologia anche dei nuovi campi; la data di pubblicazione non si può cambiare
create or replace function private.traccia_cliente() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare
  campo text; vecchio text; nuovo text;
  fonte text := coalesce(nullif(current_setting('app.fonte', true), ''), 'manuale');
begin
  new.updated_at := now();
  if coalesce(current_setting('app.ripubblica', true), '') <> '1' then
    new.pubblicato_at := old.pubblicato_at;
  end if;
  foreach campo in array array['ragione_sociale','piva','indirizzo','comune','provincia','regione','cap','telefono','email','sito','note',
                               'diretto_dal','attivo','cessato_il','cessato_motivo','stato_riserva','ultima_attivita','ambito','pubblicato_at'] loop
    execute format('select ($1).%I::text, ($2).%I::text', campo, campo) into vecchio, nuovo using old, new;
    if vecchio is distinct from nuovo then
      insert into modifiche_clienti (cliente_id, campo, valore_vecchio, valore_nuovo, fonte, utente_id)
      values (new.id, campo, vecchio, nuovo, fonte, auth.uid());
    end if;
  end loop;
  return new;
end $$;

create or replace function private.aggiorna_elenco() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op <> 'UPDATE'
     or old.ragione_sociale is distinct from new.ragione_sociale
     or old.piva is distinct from new.piva
     or old.comune is distinct from new.comune
     or old.provincia is distinct from new.provincia
     or old.regione is distinct from new.regione
     or old.attivo is distinct from new.attivo
     or old.ambito is distinct from new.ambito
     or old.pubblicato_at is distinct from new.pubblicato_at
     or (old.riservata_fino < private.oggi()) is distinct from (new.riservata_fino < private.oggi()) then
    update elenco_stato set aggiornato_at = now() where id = 1;
  end if;
  return null;
end $$;

-- "È di nuovo cliente": nuova pubblicazione, vincola da adesso
create or replace function public.riattiva_cliente(p_cliente uuid)
returns void
language plpgsql security definer set search_path = public, private as $$
declare v clienti%rowtype;
begin
  if not private.gestisce() then raise exception 'Non autorizzato'; end if;
  select * into v from clienti where id = p_cliente;
  if v.id is null then raise exception 'Cliente non trovato'; end if;
  perform set_config('app.ripubblica', '1', true);
  update clienti set attivo = true, cessato_il = null, cessato_motivo = null, pubblicato_at = now(),
                     ultima_attivita = greatest(ultima_attivita, private.oggi())
  where id = p_cliente;
  perform set_config('app.ripubblica', '', true);
  insert into registro_attivita (utente_id, azione)
  values (auth.uid(), 'ha ripubblicato ' || v.ragione_sociale || ' tra i clienti direzionali');
end $$;

create or replace function public.cessa_cliente(p_cliente uuid, p_data date, p_motivo text)
returns void
language plpgsql security definer set search_path = public, private as $$
declare v clienti%rowtype;
begin
  if not private.gestisce() then raise exception 'Non autorizzato'; end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Indica il motivo'; end if;
  select * into v from clienti where id = p_cliente;
  if v.id is null then raise exception 'Cliente non trovato'; end if;
  update clienti set attivo = false,
    cessato_il = coalesce(p_data, private.oggi()),
    cessato_motivo = left(trim(p_motivo), 500)
  where id = p_cliente;
  insert into registro_attivita (utente_id, azione)
  values (auth.uid(), 'ha tolto ' || v.ragione_sociale || ' dall''elenco direzionale · motivo: ' || left(trim(p_motivo), 500));
end $$;

-- ---------------------------------------------------------------------
-- 2. Attività documentate (solo aggiunta: non si modificano né cancellano)
-- ---------------------------------------------------------------------
create table if not exists attivita_clienti (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clienti(id) on delete cascade,
  data date not null,
  descrizione text not null check (length(trim(descrizione)) between 3 and 1000),
  file_path text,
  file_nome text,
  created_by uuid references profili(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists attivita_cliente on attivita_clienti (cliente_id, data desc);
alter table attivita_clienti enable row level security;
drop policy if exists attivita_lettura on attivita_clienti;
drop policy if exists attivita_inserimento on attivita_clienti;
create policy attivita_lettura on attivita_clienti for select using (private.vede_dettagli());
create policy attivita_inserimento on attivita_clienti for insert with check (private.gestisce());

create or replace function private.attivita_prima() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.data > private.oggi() then raise exception 'La data dell''attività non può essere nel futuro'; end if;
  if new.data < private.oggi() - 3650 then raise exception 'Data dell''attività non valida'; end if;
  if new.file_path is not null and new.file_path !~ ('^attivita/' || new.cliente_id::text || '/[0-9a-f-]{36}/[^/]+$') then
    raise exception 'Allegato non valido';
  end if;
  new.created_by := coalesce(auth.uid(), new.created_by);
  new.created_at := now();
  return new;
end $$;
create or replace function private.attivita_dopo() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  perform set_config('app.fonte', 'attività', true);
  update clienti set ultima_attivita = new.data where id = new.cliente_id and ultima_attivita < new.data;
  perform set_config('app.fonte', '', true);
  return null;
end $$;
drop trigger if exists attivita_prima on attivita_clienti;
drop trigger if exists attivita_dopo on attivita_clienti;
create trigger attivita_prima before insert on attivita_clienti for each row execute function private.attivita_prima();
create trigger attivita_dopo after insert on attivita_clienti for each row execute function private.attivita_dopo();

-- situazione iniziale per i clienti già presenti (una sola volta)
insert into attivita_clienti (cliente_id, data, descrizione)
select c.id, least(c.ultima_attivita, private.oggi()), 'Situazione iniziale: cliente direzionale dal ' || to_char(c.diretto_dal, 'DD/MM/YYYY')
from clienti c
where not exists (select 1 from attivita_clienti a where a.cliente_id = c.id);

-- tabelle del regolamento (servono già all'elenco)
create table if not exists regolamenti (
  id uuid primary key default gen_random_uuid(),
  versione text not null check (length(trim(versione)) between 1 and 60),
  in_vigore_dal date not null,
  nota text,
  file_path text not null,
  file_nome text,
  file_byte bigint,
  created_by uuid references profili(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists conferme_regolamento (
  regolamento_id uuid not null references regolamenti(id) on delete cascade,
  utente_id uuid not null references profili(id) on delete cascade,
  confermato_at timestamptz not null default now(),
  primary key (regolamento_id, utente_id)
);
alter table regolamenti enable row level security;
alter table conferme_regolamento enable row level security;
drop policy if exists regolamenti_lettura on regolamenti;
drop policy if exists regolamenti_inserimento on regolamenti;
drop policy if exists conferme_lettura on conferme_regolamento;
create policy regolamenti_lettura on regolamenti for select using (private.mio_ruolo() is not null);
create policy regolamenti_inserimento on regolamenti for insert
  with check (private.is_admin() and file_path ~ '^regolamento/[0-9a-f-]{36}/[^/]+$');
create policy conferme_lettura on conferme_regolamento for select using (private.is_admin() or utente_id = auth.uid());

-- ---------------------------------------------------------------------
-- 3. Elenco per agenti e incaricati: solo riservate e non scadute,
--    senza stato né scadenza
-- ---------------------------------------------------------------------
create or replace function private.regolamento_mancante() returns boolean
language sql stable security definer set search_path = public, private as $$
  select private.mio_ruolo()::text in ('agente', 'incaricato')
     and exists (select 1 from regolamenti r
                 where r.id = (select id from regolamenti order by created_at desc limit 1)
                   and not exists (select 1 from conferme_regolamento c where c.regolamento_id = r.id and c.utente_id = auth.uid()))
$$;

drop function if exists public.elenco_clienti_diretti(text, text);
drop function if exists public.elenco_clienti_diretti(text, text, text);

create or replace function public.elenco_clienti_diretti(p_testo text default null, p_comune text default null, p_regione text default null)
returns table (id uuid, ragione_sociale text, comune text, provincia text, regione text, piva text, riservata_dal date, nuovo boolean, ambito text)
language plpgsql stable security definer set search_path = public, private, extensions as $$
declare
  t text := nullif(trim(coalesce(p_testo, '')), '');
  ultima timestamptz;
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  if private.regolamento_mancante() then raise exception 'Prima conferma il regolamento aziendale'; end if;
  select max(pv.created_at) into ultima from prese_visione pv where pv.utente_id = auth.uid();
  return query
  select c.id, c.ragione_sociale, c.comune, c.provincia, c.regione, c.piva,
         (c.pubblicato_at at time zone 'Europe/Rome')::date,
         (ultima is not null and c.pubblicato_at > ultima),
         c.ambito
  from clienti c
  where c.attivo
    and c.riservata_fino >= private.oggi()
    and (p_comune is null or p_comune = '' or c.comune_norm = public.norm_testo(p_comune))
    and (p_regione is null or p_regione = '' or public.norm_testo(c.regione) = public.norm_testo(p_regione))
    and (t is null
         or c.ragione_sociale ilike '%' || t || '%'
         or private.norm_nome(c.ragione_sociale) like '%' || private.norm_nome(t) || '%'
         or c.comune ilike '%' || t || '%'
         or c.regione ilike '%' || t || '%'
         or (length(regexp_replace(t, '\D', '', 'g')) >= 5 and c.piva_norm like '%' || regexp_replace(t, '\D', '', 'g') || '%'))
  order by c.ragione_sociale;
end $$;

create or replace function public.regioni_clienti_diretti()
returns table (regione text)
language sql stable security definer set search_path = public, private as $$
  select min(c.regione) from clienti c
  where c.attivo and c.riservata_fino >= private.oggi()
    and nullif(trim(c.regione), '') is not null and private.mio_ruolo() is not null
  group by public.norm_testo(c.regione)
  order by 1
$$;

create or replace function public.stato_elenco() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare
  agg timestamptz;
  ultima prese_visione%rowtype;
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  select aggiornato_at into agg from elenco_stato where id = 1;
  select * into ultima from prese_visione where utente_id = auth.uid() order by created_at desc limit 1;
  return jsonb_build_object(
    'aggiornato_at', agg,
    'presa_visione_at', ultima.created_at,
    'da_confermare', ultima.id is null or agg > ultima.versione,
    'nuovi', case when ultima.id is null then 0
                  else (select count(*) from clienti where attivo and riservata_fino >= private.oggi() and pubblicato_at > ultima.created_at) end,
    'totale', (select count(*) from clienti where attivo and riservata_fino >= private.oggi()));
end $$;

-- ---------------------------------------------------------------------
-- 4. Richieste di preventivo e segnalazioni
-- ---------------------------------------------------------------------
alter table segnalazioni add column if not exists data_contatto date;
alter table segnalazioni add column if not exists file_path text;
alter table segnalazioni add column if not exists file_nome text;
alter table segnalazioni add column if not exists gia_riservata boolean not null default false;
alter table segnalazioni add column if not exists ultima_attivita date;
update segnalazioni set ultima_attivita = coalesce(gestita_at, created_at)::date where ultima_attivita is null;
alter table segnalazioni alter column ultima_attivita set default ((now() at time zone 'Europe/Rome')::date);
alter table segnalazioni drop constraint if exists segnalazioni_stato_check;
alter table segnalazioni add constraint segnalazioni_stato_check
  check (stato in ('nuova', 'in_carico', 'preventivo_inviato', 'accettato', 'non_andato', 'chiusa'));

create table if not exists segnalazioni_passaggi (
  id bigserial primary key,
  segnalazione_id uuid not null references segnalazioni(id) on delete cascade,
  stato text not null,
  nota text,
  utente_id uuid references profili(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists passaggi_segnalazione on segnalazioni_passaggi (segnalazione_id, created_at);
alter table segnalazioni_passaggi enable row level security;
drop policy if exists passaggi_lettura on segnalazioni_passaggi;
create policy passaggi_lettura on segnalazioni_passaggi for select using (
  private.is_admin() or exists (select 1 from segnalazioni s where s.id = segnalazione_id and s.utente_id = auth.uid()));

insert into segnalazioni_passaggi (segnalazione_id, stato, nota, utente_id, created_at)
select s.id, 'nuova', 'Inviata', s.utente_id, s.created_at from segnalazioni s
where not exists (select 1 from segnalazioni_passaggi p where p.segnalazione_id = s.id);

-- azienda già riservata alla direzione (stesso nome "pulito")
create or replace function private.cliente_riservato(p_nome text) returns uuid
language sql stable security definer set search_path = public, private as $$
  select c.id from clienti c
  where c.attivo and c.riservata_fino >= private.oggi()
    and length(private.norm_nome(p_nome)) >= 3
    and private.norm_nome(c.ragione_sociale) = private.norm_nome(p_nome)
  limit 1
$$;

drop function if exists public.invia_segnalazione(jsonb);
create or replace function public.invia_segnalazione(p jsonb) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  v_tipo text := p->>'tipo';
  v_id uuid;
  t text := left(trim(coalesce(p->>'testo', '')), 4000);
  v_data date;
  v_file text := nullif(trim(coalesce(p->>'file_path', '')), '');
  campo text;
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  if private.regolamento_mancante() then raise exception 'Prima conferma il regolamento aziendale'; end if;
  if v_tipo not in ('trattativa', 'informazione', 'altro') then raise exception 'Tipo non valido'; end if;
  if t = '' then raise exception 'Scrivi i dettagli'; end if;
  if v_tipo in ('trattativa', 'informazione') and nullif(trim(coalesce(p->>'azienda', '')), '') is null then
    raise exception 'Indica l''azienda';
  end if;
  begin v_data := (p->>'data_contatto')::date; exception when others then v_data := null; end;
  if v_tipo = 'trattativa' then
    foreach campo in array array['comune', 'referente', 'contatto', 'evento', 'periodo'] loop
      if nullif(trim(coalesce(p->>campo, '')), '') is null then raise exception 'Compila tutti i campi obbligatori (manca: %)', campo; end if;
    end loop;
    if (p->>'dipendenti') !~ '^\d{1,6}$' then raise exception 'Indica il numero di dipendenti'; end if;
    if v_data is null then raise exception 'Indica la data del primo contatto'; end if;
  end if;
  if v_data is not null and (v_data > private.oggi() or v_data < private.oggi() - 730) then
    raise exception 'Data del primo contatto non valida';
  end if;
  if v_file is not null and v_file !~ ('^segnalazioni/' || auth.uid()::text || '/[0-9a-f-]{36}/[^/]+$') then
    raise exception 'Allegato non valido';
  end if;

  insert into segnalazioni (utente_id, tipo, azienda, comune, dipendenti, referente, contatto, evento, periodo, testo,
                            data_contatto, file_path, file_nome, gia_riservata, ultima_attivita)
  values (auth.uid(), v_tipo,
          left(nullif(trim(p->>'azienda'), ''), 200), left(nullif(trim(p->>'comune'), ''), 100),
          case when (p->>'dipendenti') ~ '^\d{1,6}$' then (p->>'dipendenti')::int end,
          left(nullif(trim(p->>'referente'), ''), 200), left(nullif(trim(p->>'contatto'), ''), 200),
          left(nullif(trim(p->>'evento'), ''), 200), left(nullif(trim(p->>'periodo'), ''), 100), t,
          v_data, v_file, left(nullif(trim(p->>'file_nome'), ''), 200),
          private.cliente_riservato(p->>'azienda') is not null, private.oggi())
  returning id into v_id;
  insert into segnalazioni_passaggi (segnalazione_id, stato, nota) values (v_id, 'nuova', 'Inviata');
  return v_id;
end $$;

create or replace function public.aggiorna_segnalazione(p_id uuid, p_stato text, p_risposta text default null, p_cliente uuid default null)
returns void
language plpgsql security definer set search_path = public, private as $$
declare v segnalazioni%rowtype;
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  if p_stato not in ('nuova', 'in_carico', 'preventivo_inviato', 'accettato', 'non_andato', 'chiusa') then raise exception 'Stato non valido'; end if;
  select * into v from segnalazioni where id = p_id;
  if v.id is null then raise exception 'Segnalazione non trovata'; end if;
  update segnalazioni set
    stato = p_stato,
    risposta = coalesce(nullif(trim(p_risposta), ''), risposta),
    cliente_id = coalesce(p_cliente, cliente_id),
    gestita_da = auth.uid(),
    gestita_at = now(),
    ultima_attivita = case when p_stato <> v.stato then private.oggi() else ultima_attivita end
  where id = p_id;
  if p_stato <> v.stato or nullif(trim(p_risposta), '') is not null then
    insert into segnalazioni_passaggi (segnalazione_id, stato, nota) values (p_id, p_stato, left(nullif(trim(p_risposta), ''), 1000));
  end if;
end $$;

-- richieste degli incaricati per un'azienda (controllo prima di pubblicare e nella scheda)
create or replace function public.richieste_per_azienda(p_nome text)
returns table (id uuid, created_at timestamptz, autore text, azienda text, tipo text, stato text, gia_riservata boolean, ultima_attivita date)
language sql stable security definer set search_path = public, private as $$
  select s.id, s.created_at, coalesce(nullif(p.nome, ''), p.email), s.azienda, s.tipo, s.stato, s.gia_riservata, s.ultima_attivita
  from segnalazioni s join profili p on p.id = s.utente_id
  where private.gestisce()
    and s.tipo in ('trattativa', 'informazione')
    and length(private.norm_nome(p_nome)) >= 3
    and (private.norm_nome(s.azienda) = private.norm_nome(p_nome)
         or (length(private.norm_nome(p_nome)) >= 5 and private.norm_nome(s.azienda) like '%' || private.norm_nome(p_nome) || '%')
         or (length(private.norm_nome(s.azienda)) >= 5 and private.norm_nome(p_nome) like '%' || private.norm_nome(s.azienda) || '%'))
  order by s.created_at
  limit 50
$$;

-- ---------------------------------------------------------------------
-- 5. Regolamento aziendale (PDF, a versioni) e conferme
-- ---------------------------------------------------------------------


create or replace function public.regolamento_da_confermare() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select case when private.regolamento_mancante() then
    (select jsonb_build_object('id', r.id, 'versione', r.versione, 'in_vigore_dal', r.in_vigore_dal, 'nota', r.nota,
                               'file_path', r.file_path, 'file_nome', r.file_nome)
     from regolamenti r order by r.created_at desc limit 1)
  end
$$;

create or replace function public.conferma_regolamento(p_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare v regolamenti%rowtype;
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  select * into v from regolamenti order by created_at desc limit 1;
  if v.id is null or v.id <> p_id then raise exception 'Versione non più attuale: ricarica la pagina'; end if;
  insert into conferme_regolamento (regolamento_id, utente_id) values (p_id, auth.uid()) on conflict do nothing;
  insert into registro_attivita (utente_id, azione)
  values (auth.uid(), 'ha confermato di aver letto il regolamento aziendale versione ' || v.versione);
end $$;

-- ---------------------------------------------------------------------
-- 6. Allegati (bucket privato): richieste, attività, regolamento
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('allegati', 'allegati', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

drop policy if exists allegati_lettura on storage.objects;
drop policy if exists allegati_caricamento on storage.objects;
create policy allegati_lettura on storage.objects for select to authenticated
  using (bucket_id = 'allegati' and (
    (split_part(name, '/', 1) = 'segnalazioni' and (private.is_admin() or split_part(name, '/', 2) = auth.uid()::text))
    or (split_part(name, '/', 1) = 'attivita' and private.vede_dettagli())
    or (split_part(name, '/', 1) = 'regolamento' and private.mio_ruolo() is not null)));
create policy allegati_caricamento on storage.objects for insert to authenticated
  with check (bucket_id = 'allegati' and (
    (split_part(name, '/', 1) = 'segnalazioni' and split_part(name, '/', 2) = auth.uid()::text and private.mio_ruolo() is not null)
    or (split_part(name, '/', 1) = 'attivita' and private.gestisce())
    or (split_part(name, '/', 1) = 'regolamento' and private.is_admin())));
-- nessuna modifica o cancellazione: gli allegati restano come prova

-- ---------------------------------------------------------------------
-- 7. Addendum firmato: senza data, agenti e incaricati non si attivano
-- ---------------------------------------------------------------------
alter table profili add column if not exists addendum_firmato_il date;

-- chi è già attivo senza data viene disattivato (lo riattivi dopo aver indicato la data)
update profili set attivo = false
where ruolo::text in ('agente', 'incaricato') and attivo and addendum_firmato_il is null;

create or replace function private.controlla_addendum() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if new.ruolo::text in ('agente', 'incaricato') and new.attivo and new.addendum_firmato_il is null
     and (tg_op = 'INSERT' or old.attivo is distinct from new.attivo or old.ruolo is distinct from new.ruolo
          or old.addendum_firmato_il is distinct from new.addendum_firmato_il) then
    raise exception 'Indica la data di firma dell''addendum prima di attivare l''account';
  end if;
  if new.addendum_firmato_il is not null and new.addendum_firmato_il > private.oggi() then
    raise exception 'La data di firma dell''addendum non può essere nel futuro';
  end if;
  return new;
end $$;
drop trigger if exists controlla_addendum on profili;
create trigger controlla_addendum before insert or update on profili
  for each row execute function private.controlla_addendum();

create or replace function private.crea_profilo() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into profili (id, email, nome, ruolo, addendum_firmato_il)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nome', ''),
    coalesce((new.raw_user_meta_data->>'ruolo')::ruolo_utente, 'incaricato'),
    private.data_da_testo(new.raw_user_meta_data->>'addendum')
  );
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 8. Import: stato, ultima attività e ambito (per classificare l'elenco)
-- ---------------------------------------------------------------------
create or replace function private.stato_da_testo(t text) returns text
language sql immutable set search_path = '' as $$
  select case when t is null or trim(t) = '' then null
              when lower(t) like '%tratt%' then 'trattativa'
              when lower(t) like '%client%' then 'cliente' end
$$;
create or replace function private.ambito_da_testo(t text) returns text
language sql immutable set search_path = '' as $$
  select case when t is null or trim(t) = '' then null
              when lower(t) like '%local%' or lower(t) like '%sponsor%' then 'locale'
              when lower(t) like '%nazional%' or lower(t) like '%aziendal%' then 'nazionale' end
$$;

drop function if exists public.importa_clienti(jsonb, boolean);
create or replace function public.importa_clienti(p_righe jsonb, p_anteprima boolean default true)
returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  r jsonb;
  v_piva text; v_nome text; v_com text;
  v_es clienti%rowtype;
  v_id uuid;
  v_stato text; v_amb text; v_ult date; v_desc text;
  oggi date := private.oggi();
  n_nuovi int := 0; n_aggiornati int := 0; n_non_attivi int := 0; n_scartati int := 0;
  viste_piva text[] := '{}'; visti_nomi text[] := '{}';
begin
  if not private.gestisce() then raise exception 'Non hai il permesso di importare'; end if;
  if jsonb_typeof(p_righe) <> 'array' or jsonb_array_length(p_righe) > 5000 then raise exception 'Dati non validi'; end if;
  perform set_config('app.fonte', 'import', true);

  for r in select * from jsonb_array_elements(p_righe) loop
    if nullif(trim(r->>'ragione_sociale'), '') is null then n_scartati := n_scartati + 1; continue; end if;
    v_piva := public.norm_piva(r->>'piva');
    v_nome := private.norm_nome(r->>'ragione_sociale');
    v_com := public.norm_testo(r->>'comune');
    v_stato := private.stato_da_testo(r->>'stato_riserva');
    v_amb := private.ambito_da_testo(r->>'ambito');
    v_ult := private.data_da_testo(r->>'ultima_attivita');
    if v_ult > oggi then v_ult := null; end if;
    v_desc := left(nullif(trim(r->>'descrizione_attivita'), ''), 1000);
    v_es := null;

    if v_piva is not null then
      select * into v_es from clienti where piva_norm = v_piva;
    end if;
    if v_es.id is null and v_nome <> '' then
      select * into v_es from clienti c
      where private.norm_nome(c.ragione_sociale) = v_nome
        and (c.comune_norm is null or v_com is null or c.comune_norm = v_com)
      limit 1;
    end if;

    if v_es.id is not null then
      if not v_es.attivo then n_non_attivi := n_non_attivi + 1; continue; end if;
      n_aggiornati := n_aggiornati + 1;
      if not p_anteprima then
        update clienti set
          piva = coalesce(piva, nullif(r->>'piva', '')),
          indirizzo = coalesce(indirizzo, nullif(r->>'indirizzo', '')),
          comune = coalesce(comune, nullif(trim(r->>'comune'), '')),
          provincia = coalesce(provincia, nullif(r->>'provincia', '')),
          regione = coalesce(regione, nullif(trim(r->>'regione'), '')),
          cap = coalesce(cap, nullif(r->>'cap', '')),
          telefono = coalesce(telefono, nullif(r->>'telefono', '')),
          email = coalesce(email, nullif(r->>'email', '')),
          sito = coalesce(sito, nullif(r->>'sito', '')),
          note = coalesce(note, nullif(r->>'note', '')),
          stato_riserva = coalesce(v_stato, stato_riserva),
          ambito = coalesce(v_amb, ambito)
        where id = v_es.id;
        if v_ult is not null then
          if v_ult < v_es.ultima_attivita then
            update clienti set ultima_attivita = v_ult where id = v_es.id;
          end if;
          insert into attivita_clienti (cliente_id, data, descrizione)
          values (v_es.id, v_ult, coalesce(v_desc, 'Attività indicata nell''import'));
        end if;
      end if;
      continue;
    end if;

    if (v_piva is not null and v_piva = any (viste_piva)) or (v_nome <> '' and v_nome = any (visti_nomi)) then
      n_aggiornati := n_aggiornati + 1;
      continue;
    end if;
    viste_piva := viste_piva || v_piva;
    visti_nomi := visti_nomi || v_nome;

    n_nuovi := n_nuovi + 1;
    if not p_anteprima then
      insert into clienti (ragione_sociale, piva, indirizzo, comune, provincia, regione, cap, telefono, email, sito, note,
                           diretto_dal, stato_riserva, ultima_attivita, ambito, created_by)
      values (trim(r->>'ragione_sociale'), nullif(r->>'piva', ''), nullif(r->>'indirizzo', ''), nullif(trim(r->>'comune'), ''),
              nullif(r->>'provincia', ''), nullif(trim(r->>'regione'), ''), nullif(r->>'cap', ''), nullif(r->>'telefono', ''), nullif(r->>'email', ''),
              nullif(r->>'sito', ''), nullif(r->>'note', ''),
              coalesce(private.data_da_testo(r->>'diretto_dal'), oggi),
              coalesce(v_stato, 'cliente'),
              coalesce(v_ult, private.data_da_testo(r->>'diretto_dal'), oggi),
              v_amb, auth.uid())
      returning id into v_id;
      insert into attivita_clienti (cliente_id, data, descrizione)
      values (v_id, least(coalesce(v_ult, private.data_da_testo(r->>'diretto_dal'), oggi), oggi), coalesce(v_desc, 'Inserito da import'));
      if nullif(trim(r->>'referente_nome'), '') is not null then
        insert into referenti_clienti (cliente_id, nome, ruolo, telefono, email)
        values (v_id, trim(r->>'referente_nome'), nullif(r->>'referente_ruolo', ''),
                nullif(r->>'referente_telefono', ''), nullif(r->>'referente_email', ''));
      end if;
    end if;
  end loop;

  return jsonb_build_object('nuovi', n_nuovi, 'aggiornati', n_aggiornati, 'non_attivi', n_non_attivi, 'scartati', n_scartati,
                            'incaricati_non_trovati', '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 9. Cruscotto amministratore
-- ---------------------------------------------------------------------
create or replace function public.stato_sistema() returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'clienti', (select count(*) from clienti where attivo and riservata_fino >= private.oggi()),
    'trattative', (select count(*) from clienti where attivo and riservata_fino >= private.oggi() and stato_riserva = 'trattativa'),
    'in_scadenza', (select count(*) from clienti where attivo and riservata_fino between private.oggi() and private.oggi() + 30),
    'scadute', (select count(*) from clienti where attivo and riservata_fino < private.oggi()),
    'non_attivi', (select count(*) from clienti where not attivo),
    'utenti', (select count(*) from profili where attivo),
    'aggiornato_at', (select aggiornato_at from elenco_stato where id = 1),
    'file_bytes', (select coalesce(sum(file_byte), 0) from contenuti));
end $$;

-- ---------------------------------------------------------------------
-- Permessi
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.crea_profilo() from authenticated;
revoke execute on function private.traccia_cliente() from authenticated;
revoke execute on function private.aggiorna_elenco() from authenticated;
revoke execute on function private.contenuto_aggiornato() from authenticated;
revoke execute on function private.attivita_prima() from authenticated;
revoke execute on function private.attivita_dopo() from authenticated;
revoke execute on function private.controlla_addendum() from authenticated;
