-- =====================================================================
-- WelfareCare · CRM Clienti Diretti — base: utenti, ruoli, sicurezza
-- (solo per un progetto Supabase NUOVO: è già incluso in setup_completo.sql)
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

create type ruolo_utente as enum ('admin', 'direzione', 'ufficio', 'agente', 'incaricato');

-- ---------------------------------------------------------------------
-- Normalizzazioni (doppioni e ricerche)
-- ---------------------------------------------------------------------
create or replace function public.norm_tel(t text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text;
begin
  if t is null then return null; end if;
  d := regexp_replace(t, '\D', '', 'g');
  if d like '0039%' then d := substr(d, 5);
  elsif t ~ '^\s*\+39' then d := substr(d, 3);
  end if;
  return nullif(d, '');
end $$;

create or replace function public.norm_piva(t text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text;
begin
  if t is null then return null; end if;
  d := regexp_replace(t, '\D', '', 'g');
  if d = '' then return null; end if;
  if length(d) < 11 then d := lpad(d, 11, '0'); end if; -- Excel perde gli zeri iniziali
  return d;
end $$;

create or replace function public.norm_testo(t text) returns text
language sql immutable set search_path = '' as $$
  select nullif(lower(trim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g'))), '')
$$;

-- ---------------------------------------------------------------------
-- Utenti
-- ---------------------------------------------------------------------
create table profili (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nome text not null default '',
  ruolo ruolo_utente not null default 'incaricato',
  attivo boolean not null default true,
  permessi jsonb not null default '{}'::jsonb,
  zona text,
  created_at timestamptz not null default now()
);

create table registro_attivita (
  id bigserial primary key,
  utente_id uuid references profili(id),
  azione text not null,
  created_at timestamptz not null default now()
);
create index registro_data on registro_attivita (created_at desc);

-- ---------------------------------------------------------------------
-- Zona privata (non esposta dalle API): controlli di ruolo e trigger
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ruolo dell'utente collegato; amministratore e direzione solo con doppia verifica
create or replace function private.mio_ruolo() returns ruolo_utente
language sql stable security definer set search_path = public, private as $$
  select ruolo from profili
  where id = auth.uid()
    and attivo
    and (ruolo not in ('admin', 'direzione')
         or coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2')
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(private.mio_ruolo() = 'admin', false)
$$;

create or replace function private.crea_profilo() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into profili (id, email, nome, ruolo)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nome', ''),
    coalesce((new.raw_user_meta_data->>'ruolo')::ruolo_utente, 'incaricato')
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.crea_profilo();

-- nome "pulito" per confrontare ragioni sociali
create or replace function private.norm_nome(t text) returns text
language sql immutable set search_path = '' as $$
  select trim(regexp_replace(
           regexp_replace(lower(coalesce(t, '')),
             '\m(s\.?r\.?l\.?s?|s\.?p\.?a\.?|s\.?n\.?c\.?|s\.?a\.?s\.?|s\.?s\.?d\.?|societa|società|soc\.?|coop\.?|cooperativa|unipersonale|in liquidazione)\M', ' ', 'g'),
           '[^a-z0-9àèéìòù]+', ' ', 'g'))
$$;

create or replace function public.registra_attivita(p_azione text) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  insert into registro_attivita (utente_id, azione) values (auth.uid(), p_azione);
end $$;

alter table profili enable row level security;
alter table registro_attivita enable row level security;

create policy profili_se_stesso on profili for select using (id = auth.uid());
create policy profili_admin on profili for all using (private.is_admin()) with check (private.is_admin());
create policy registro_lettura on registro_attivita for select using (private.is_admin());

-- =====================================================================
-- WelfareCare · CRM Clienti Direzionali — anagrafica delle aziende
-- con gestione direzionale.
--   · amministratore e ufficio: vedono tutto e gestiscono l'anagrafica
--   · direzione: vede tutto, non modifica
--   · agenti e incaricati: SOLO nome, comune, P.IVA e data, in consultazione
-- (incluso in setup_completo.sql e in 11_passaggio_clienti_diretti.sql)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Controlli di ruolo
-- ---------------------------------------------------------------------
create or replace function private.gestisce() returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(private.mio_ruolo() in ('admin', 'ufficio'), false)
$$;

create or replace function private.vede_dettagli() returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(private.mio_ruolo() in ('admin', 'direzione', 'ufficio'), false)
$$;

drop policy if exists profili_lettura on profili;
create policy profili_lettura on profili for select using (private.vede_dettagli());

-- ---------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------
create table clienti (
  id uuid primary key default gen_random_uuid(),
  ragione_sociale text not null check (length(trim(ragione_sociale)) > 0),
  piva text,
  piva_norm text generated always as (public.norm_piva(piva)) stored,
  indirizzo text,
  comune text,
  comune_norm text generated always as (public.norm_testo(comune)) stored,
  provincia text,
  regione text,
  cap text,
  telefono text,
  email text,
  sito text,
  note text,
  diretto_dal date not null default ((now() at time zone 'Europe/Rome')::date),
  attivo boolean not null default true,
  cessato_il date,
  cessato_motivo text,
  created_by uuid references profili(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index clienti_piva_unica on clienti (piva_norm) where piva_norm is not null;
create index clienti_comune on clienti (comune_norm);
create index clienti_nome_trgm on clienti using gin (ragione_sociale extensions.gin_trgm_ops);
create index clienti_nome_norm on clienti (private.norm_nome(ragione_sociale));

create table referenti_clienti (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clienti(id) on delete cascade,
  nome text not null,
  ruolo text,
  telefono text,
  email text,
  created_at timestamptz not null default now()
);
create index referenti_clienti_cliente on referenti_clienti (cliente_id);

create table modifiche_clienti (
  id bigserial primary key,
  cliente_id uuid not null references clienti(id) on delete cascade,
  campo text not null,
  valore_vecchio text,
  valore_nuovo text,
  fonte text not null default 'manuale',
  utente_id uuid references profili(id),
  created_at timestamptz not null default now()
);
create index modifiche_clienti_cliente on modifiche_clienti (cliente_id, created_at desc);

-- quando è cambiato l'elenco che vedono gli agenti
create table elenco_stato (
  id int primary key default 1 check (id = 1),
  aggiornato_at timestamptz not null default now()
);
insert into elenco_stato (id) values (1);

-- conferme "ho preso visione" degli agenti
create table prese_visione (
  id bigserial primary key,
  utente_id uuid not null references profili(id) on delete cascade,
  versione timestamptz not null,
  created_at timestamptz not null default now()
);
create index prese_visione_utente on prese_visione (utente_id, created_at desc);

-- ---------------------------------------------------------------------
-- Trigger: cronologia modifiche e "versione" dell'elenco agenti
-- ---------------------------------------------------------------------
create or replace function private.traccia_cliente() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare
  campo text; vecchio text; nuovo text;
  fonte text := coalesce(nullif(current_setting('app.fonte', true), ''), 'manuale');
begin
  new.updated_at := now();
  foreach campo in array array['ragione_sociale','piva','indirizzo','comune','provincia','regione','cap','telefono','email','sito','note','diretto_dal','attivo','cessato_il','cessato_motivo'] loop
    execute format('select ($1).%I::text, ($2).%I::text', campo, campo) into vecchio, nuovo using old, new;
    if vecchio is distinct from nuovo then
      insert into modifiche_clienti (cliente_id, campo, valore_vecchio, valore_nuovo, fonte, utente_id)
      values (new.id, campo, vecchio, nuovo, fonte, auth.uid());
    end if;
  end loop;
  return new;
end $$;

create trigger clienti_modifiche before update on clienti
  for each row execute function private.traccia_cliente();

create or replace function private.aggiorna_elenco() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op <> 'UPDATE'
     or old.ragione_sociale is distinct from new.ragione_sociale
     or old.piva is distinct from new.piva
     or old.comune is distinct from new.comune
     or old.provincia is distinct from new.provincia
     or old.regione is distinct from new.regione
     or old.diretto_dal is distinct from new.diretto_dal
     or old.attivo is distinct from new.attivo then
    update elenco_stato set aggiornato_at = now() where id = 1;
  end if;
  return null;
end $$;

create trigger clienti_elenco after insert or update or delete on clienti
  for each row execute function private.aggiorna_elenco();

-- ---------------------------------------------------------------------
-- Regole per riga
-- ---------------------------------------------------------------------
alter table clienti enable row level security;
alter table referenti_clienti enable row level security;
alter table modifiche_clienti enable row level security;
alter table elenco_stato enable row level security;
alter table prese_visione enable row level security;

create policy clienti_lettura on clienti for select using (private.vede_dettagli());
create policy clienti_inserimento on clienti for insert with check (private.gestisce());
create policy clienti_modifica on clienti for update using (private.gestisce()) with check (private.gestisce());
create policy clienti_eliminazione on clienti for delete using (private.is_admin());

create policy referenti_lettura on referenti_clienti for select using (private.vede_dettagli());
create policy referenti_scrittura on referenti_clienti for all using (private.gestisce()) with check (private.gestisce());

create policy modifiche_lettura on modifiche_clienti for select using (private.vede_dettagli());
create policy elenco_lettura on elenco_stato for select using (private.mio_ruolo() is not null);
create policy visione_lettura on prese_visione for select using (private.is_admin() or utente_id = auth.uid());

-- ---------------------------------------------------------------------
-- Funzioni per tutti gli utenti attivi (agenti compresi)
-- ---------------------------------------------------------------------

-- Elenco per la consultazione: SOLO nome, comune, P.IVA, data
create or replace function public.elenco_clienti_diretti(p_testo text default null, p_comune text default null, p_regione text default null)
returns table (id uuid, ragione_sociale text, comune text, provincia text, regione text, piva text, diretto_dal date, nuovo boolean, cliente_di text)
language plpgsql stable security definer set search_path = public, private, extensions as $$
declare
  t text := nullif(trim(coalesce(p_testo, '')), '');
  ultima timestamptz;
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  select max(pv.created_at) into ultima from prese_visione pv where pv.utente_id = auth.uid();
  return query
  select c.id, c.ragione_sociale, c.comune, c.provincia, c.regione, c.piva, c.diretto_dal,
         (ultima is not null and c.created_at > ultima),
         (select string_agg(nullif(p.nome, ''), ', ' order by p.nome)
            from clienti_seguiti cs join profili p on p.id = cs.utente_id
           where cs.cliente_id = c.id)
  from clienti c
  where c.attivo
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

create or replace function public.comuni_clienti_diretti()
returns table (comune text)
language sql stable security definer set search_path = public, private as $$
  select min(c.comune) from clienti c
  where c.attivo and c.comune_norm is not null and private.mio_ruolo() is not null
  group by c.comune_norm
  order by 1
$$;

create or replace function public.regioni_clienti_diretti()
returns table (regione text)
language sql stable security definer set search_path = public, private as $$
  select min(c.regione) from clienti c
  where c.attivo and nullif(trim(c.regione), '') is not null and private.mio_ruolo() is not null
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
                  else (select count(*) from clienti where attivo and created_at > ultima.created_at) end,
    'totale', (select count(*) from clienti where attivo));
end $$;

create or replace function public.prendi_visione() returns void
language plpgsql security definer set search_path = public, private as $$
declare agg timestamptz;
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  select aggiornato_at into agg from elenco_stato where id = 1;
  insert into prese_visione (utente_id, versione) values (auth.uid(), agg);
  insert into registro_attivita (utente_id, azione)
  values (auth.uid(), 'ha preso visione dell''elenco clienti direzionali (aggiornato al ' ||
          to_char(agg at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI') || ')');
end $$;

-- ---------------------------------------------------------------------
-- Funzioni per l'ufficio
-- ---------------------------------------------------------------------
create or replace function private.data_da_testo(t text) returns date
language plpgsql immutable set search_path = '' as $$
declare m text[];
begin
  if t is null or trim(t) = '' then return null; end if;
  m := regexp_match(trim(t), '^(\d{4})-(\d{1,2})-(\d{1,2})');
  if m is not null then return make_date(m[1]::int, m[2]::int, m[3]::int); end if;
  m := regexp_match(trim(t), '^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})');
  if m is not null then
    return make_date(case when length(m[3]) = 2 then 2000 + m[3]::int else m[3]::int end, m[2]::int, m[1]::int);
  end if;
  return null;
exception when others then
  return null;
end $$;

-- "Cliente di": trova l'utente (agente o incaricato) dal nome o dalla mail scritti nel file
create or replace function private.trova_incaricato(t text) returns uuid
language sql stable security definer set search_path = public, private as $$
  with v as (select public.norm_testo(t) as n)
  select p.id from profili p, v
  where p.ruolo::text in ('agente', 'incaricato')
    and v.n is not null
    and (lower(p.email) = v.n
         or public.norm_testo(p.nome) = v.n
         or (select string_agg(w, ' ' order by w) from unnest(string_to_array(public.norm_testo(p.nome), ' ')) w)
          = (select string_agg(w, ' ' order by w) from unnest(string_to_array(v.n, ' ')) w))
  order by p.attivo desc
  limit 1
$$;

create or replace function private.nomi_incaricati(t text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(trim(x)) filter (where trim(x) <> ''), '{}')
  from unnest(regexp_split_to_array(coalesce(t, ''), '\s*[,;/+]\s*|\s+e\s+')) x
$$;

create or replace function private.collega_incaricati(p_cliente uuid, t text, p_anteprima boolean, p_ignora text[])
returns void
language plpgsql security definer set search_path = public, private as $$
declare n text; u uuid;
begin
  if p_anteprima or p_cliente is null then return; end if;
  foreach n in array private.nomi_incaricati(t) loop
    u := private.trova_incaricato(n);
    if u is not null then
      insert into clienti_seguiti (cliente_id, utente_id) values (p_cliente, u) on conflict do nothing;
    end if;
  end loop;
end $$;

create or replace function private.incaricati_non_trovati(t text, acc text[]) returns text[]
language plpgsql stable security definer set search_path = public, private as $$
declare n text;
begin
  foreach n in array private.nomi_incaricati(t) loop
    if private.trova_incaricato(n) is null and not (n = any (acc)) then acc := acc || n; end if;
  end loop;
  return acc;
end $$;

-- p_righe: ragione_sociale, piva, indirizzo, comune, provincia, regione, cap, telefono, email, sito, cliente_di,
--          note, diretto_dal, referente_nome, referente_ruolo, referente_telefono, referente_email
create or replace function public.importa_clienti(p_righe jsonb, p_anteprima boolean default true)
returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  r jsonb;
  v_piva text; v_nome text; v_com text;
  v_es clienti%rowtype;
  v_id uuid;
  oggi date := (now() at time zone 'Europe/Rome')::date;
  n_nuovi int := 0; n_aggiornati int := 0; n_non_attivi int := 0; n_scartati int := 0;
  viste_piva text[] := '{}'; visti_nomi text[] := '{}';
  v_nome_inc text; v_utente uuid; v_dest uuid;
  non_trovati text[] := '{}';
begin
  if not private.gestisce() then raise exception 'Non hai il permesso di importare'; end if;
  perform set_config('app.fonte', 'import', true);

  for r in select * from jsonb_array_elements(p_righe) loop
    if nullif(trim(r->>'ragione_sociale'), '') is null then n_scartati := n_scartati + 1; continue; end if;
    v_piva := public.norm_piva(r->>'piva');
    v_nome := private.norm_nome(r->>'ragione_sociale');
    v_com := public.norm_testo(r->>'comune');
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

    v_dest := null;
    if v_es.id is not null then
      if not v_es.attivo then n_non_attivi := n_non_attivi + 1; continue; end if;
      n_aggiornati := n_aggiornati + 1;
      v_dest := v_es.id;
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
          note = coalesce(note, nullif(r->>'note', ''))
        where id = v_es.id;
      end if;
      perform private.collega_incaricati(v_dest, r->>'cliente_di', p_anteprima, non_trovati);
      non_trovati := private.incaricati_non_trovati(r->>'cliente_di', non_trovati);
      continue;
    end if;

    -- doppioni dentro lo stesso file
    if (v_piva is not null and v_piva = any (viste_piva)) or (v_nome <> '' and v_nome = any (visti_nomi)) then
      n_aggiornati := n_aggiornati + 1;
      continue;
    end if;
    viste_piva := viste_piva || v_piva;
    visti_nomi := visti_nomi || v_nome;

    n_nuovi := n_nuovi + 1;
    if not p_anteprima then
      insert into clienti (ragione_sociale, piva, indirizzo, comune, provincia, regione, cap, telefono, email, sito, note, diretto_dal, created_by)
      values (trim(r->>'ragione_sociale'), nullif(r->>'piva', ''), nullif(r->>'indirizzo', ''), nullif(trim(r->>'comune'), ''),
              nullif(r->>'provincia', ''), nullif(trim(r->>'regione'), ''), nullif(r->>'cap', ''), nullif(r->>'telefono', ''), nullif(r->>'email', ''),
              nullif(r->>'sito', ''), nullif(r->>'note', ''),
              coalesce(private.data_da_testo(r->>'diretto_dal'), oggi), auth.uid())
      returning id into v_id;
      if nullif(trim(r->>'referente_nome'), '') is not null then
        insert into referenti_clienti (cliente_id, nome, ruolo, telefono, email)
        values (v_id, trim(r->>'referente_nome'), nullif(r->>'referente_ruolo', ''),
                nullif(r->>'referente_telefono', ''), nullif(r->>'referente_email', ''));
      end if;
      perform private.collega_incaricati(v_id, r->>'cliente_di', false, non_trovati);
    end if;
    non_trovati := private.incaricati_non_trovati(r->>'cliente_di', non_trovati);
  end loop;

  return jsonb_build_object('nuovi', n_nuovi, 'aggiornati', n_aggiornati, 'non_attivi', n_non_attivi, 'scartati', n_scartati,
                            'incaricati_non_trovati', to_jsonb(non_trovati));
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
    cessato_il = coalesce(p_data, (now() at time zone 'Europe/Rome')::date),
    cessato_motivo = trim(p_motivo)
  where id = p_cliente;
  insert into registro_attivita (utente_id, azione)
  values (auth.uid(), 'ha segnato ' || v.ragione_sociale || ' come non più cliente direzionale · motivo: ' || trim(p_motivo));
end $$;

create or replace function public.riattiva_cliente(p_cliente uuid)
returns void
language plpgsql security definer set search_path = public, private as $$
declare v clienti%rowtype;
begin
  if not private.gestisce() then raise exception 'Non autorizzato'; end if;
  select * into v from clienti where id = p_cliente;
  if v.id is null then raise exception 'Cliente non trovato'; end if;
  update clienti set attivo = true, cessato_il = null, cessato_motivo = null where id = p_cliente;
  insert into registro_attivita (utente_id, azione)
  values (auth.uid(), 'ha riattivato ' || v.ragione_sociale || ' come cliente direzionale');
end $$;

-- ---------------------------------------------------------------------
-- Funzioni per l'amministratore
-- ---------------------------------------------------------------------
create or replace function public.prese_visione_utenti()
returns table (utente_id uuid, ultima timestamptz, versione timestamptz)
language sql stable security definer set search_path = public, private as $$
  select distinct on (pv.utente_id) pv.utente_id, pv.created_at, pv.versione
  from prese_visione pv
  where private.is_admin()
  order by pv.utente_id, pv.created_at desc
$$;

create or replace function public.stato_sistema() returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'clienti', (select count(*) from clienti where attivo),
    'non_attivi', (select count(*) from clienti where not attivo),
    'utenti', (select count(*) from profili where attivo),
    'aggiornato_at', (select aggiornato_at from elenco_stato where id = 1));
end $$;

-- ---------------------------------------------------------------------
-- Permessi di esecuzione
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.crea_profilo() from authenticated;
revoke execute on function private.traccia_cliente() from authenticated;
revoke execute on function private.aggiorna_elenco() from authenticated;

-- =====================================================================
-- WelfareCare · CRM Clienti Eventi Aziendali — Formazione, Segnalazioni,
-- "Seguito da" sui clienti.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Seguito da: chi ha gestito il cliente (nessuno = la direzione)
-- ---------------------------------------------------------------------
create table if not exists clienti_seguiti (
  cliente_id uuid not null references clienti(id) on delete cascade,
  utente_id uuid not null references profili(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (cliente_id, utente_id)
);
alter table clienti_seguiti enable row level security;
drop policy if exists seguiti_lettura on clienti_seguiti;
drop policy if exists seguiti_scrittura on clienti_seguiti;
create policy seguiti_lettura on clienti_seguiti for select using (private.vede_dettagli());
create policy seguiti_scrittura on clienti_seguiti for all using (private.gestisce()) with check (private.gestisce());

-- ---------------------------------------------------------------------
-- Formazione: pillole, tips, documenti pubblicati dall'amministratore
-- ---------------------------------------------------------------------
create table if not exists contenuti (
  id uuid primary key default gen_random_uuid(),
  titolo text not null check (length(trim(titolo)) > 0),
  categoria text not null default 'pillola' check (categoria in ('pillola', 'tips', 'documento', 'formazione', 'avviso')),
  testo text,
  link text check (link is null or link ~* '^https?://'),
  file_path text,
  file_nome text,
  file_byte bigint,
  destinatari text not null default 'campo' check (destinatari in ('campo', 'agenti', 'incaricati', 'tutti')),
  pubblicato boolean not null default false,
  pubblicato_at timestamptz,
  archiviato boolean not null default false,
  created_by uuid references profili(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists contenuti_data on contenuti (pubblicato_at desc);

create table if not exists letture (
  contenuto_id uuid not null references contenuti(id) on delete cascade,
  utente_id uuid not null references profili(id) on delete cascade,
  letto_at timestamptz not null default now(),
  primary key (contenuto_id, utente_id)
);

-- chi vede un contenuto: l'amministratore sempre; gli altri solo se pubblicato, non archiviato e destinato a loro
create or replace function private.vede_contenuto(p_destinatari text, p_pubblicato boolean, p_archiviato boolean)
returns boolean
language sql stable security definer set search_path = public, private as $$
  select case
    when private.is_admin() then true
    when private.mio_ruolo() is null or not p_pubblicato or p_archiviato then false
    else p_destinatari = 'tutti'
      or (p_destinatari = 'campo' and private.mio_ruolo()::text in ('agente', 'incaricato'))
      or (p_destinatari = 'agenti' and private.mio_ruolo()::text = 'agente')
      or (p_destinatari = 'incaricati' and private.mio_ruolo()::text = 'incaricato')
  end
$$;

create or replace function private.contenuto_aggiornato() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.pubblicato and (tg_op = 'INSERT' or not old.pubblicato) then new.pubblicato_at := now(); end if;
  return new;
end $$;
drop trigger if exists contenuti_aggiornati on contenuti;
create trigger contenuti_aggiornati before insert or update on contenuti
  for each row execute function private.contenuto_aggiornato();

alter table contenuti enable row level security;
alter table letture enable row level security;
drop policy if exists contenuti_lettura on contenuti;
drop policy if exists contenuti_admin on contenuti;
drop policy if exists letture_lettura on letture;
create policy contenuti_lettura on contenuti for select using (private.vede_contenuto(destinatari, pubblicato, archiviato));
create policy contenuti_admin on contenuti for all using (private.is_admin()) with check (private.is_admin());
create policy letture_lettura on letture for select using (private.is_admin() or utente_id = auth.uid());

create or replace function public.segna_letto(p_contenuto uuid) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not exists (select 1 from contenuti c where c.id = p_contenuto
                 and private.vede_contenuto(c.destinatari, c.pubblicato, c.archiviato)) then
    raise exception 'Non autorizzato';
  end if;
  insert into letture (contenuto_id, utente_id) values (p_contenuto, auth.uid())
  on conflict do nothing;
end $$;

-- File: archivio privato, massimo 50 MB per file
insert into storage.buckets (id, name, public, file_size_limit)
values ('formazione', 'formazione', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists formazione_lettura on storage.objects;
drop policy if exists formazione_caricamento on storage.objects;
drop policy if exists formazione_modifica on storage.objects;
drop policy if exists formazione_eliminazione on storage.objects;
create policy formazione_lettura on storage.objects for select to authenticated
  using (bucket_id = 'formazione' and exists (
    select 1 from public.contenuti c
    where c.file_path = storage.objects.name
      and private.vede_contenuto(c.destinatari, c.pubblicato, c.archiviato)));
create policy formazione_caricamento on storage.objects for insert to authenticated
  with check (bucket_id = 'formazione' and private.is_admin());
create policy formazione_modifica on storage.objects for update to authenticated
  using (bucket_id = 'formazione' and private.is_admin());
create policy formazione_eliminazione on storage.objects for delete to authenticated
  using (bucket_id = 'formazione' and private.is_admin());

-- ---------------------------------------------------------------------
-- Segnalazioni da agenti e incaricati (le gestisce l'amministratore)
-- ---------------------------------------------------------------------
create table if not exists segnalazioni (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references profili(id) on delete cascade,
  tipo text not null check (tipo in ('trattativa', 'informazione', 'altro')),
  azienda text,
  comune text,
  dipendenti int check (dipendenti is null or dipendenti >= 0),
  referente text,
  contatto text,
  evento text,
  periodo text,
  testo text not null check (length(trim(testo)) > 0),
  stato text not null default 'nuova' check (stato in ('nuova', 'in_carico', 'chiusa')),
  risposta text,
  cliente_id uuid references clienti(id) on delete set null,
  gestita_da uuid references profili(id),
  gestita_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists segnalazioni_stato on segnalazioni (stato, created_at desc);
create index if not exists segnalazioni_utente on segnalazioni (utente_id, created_at desc);

alter table segnalazioni enable row level security;
drop policy if exists segnalazioni_lettura on segnalazioni;
create policy segnalazioni_lettura on segnalazioni for select using (private.is_admin() or utente_id = auth.uid());

create or replace function public.invia_segnalazione(p jsonb) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  v_tipo text := p->>'tipo';
  v_id uuid;
  t text := left(trim(coalesce(p->>'testo', '')), 4000);
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  if v_tipo not in ('trattativa', 'informazione', 'altro') then raise exception 'Tipo non valido'; end if;
  if t = '' then raise exception 'Scrivi i dettagli della segnalazione'; end if;
  if v_tipo in ('trattativa', 'informazione') and nullif(trim(coalesce(p->>'azienda', '')), '') is null then
    raise exception 'Indica l''azienda';
  end if;
  insert into segnalazioni (utente_id, tipo, azienda, comune, dipendenti, referente, contatto, evento, periodo, testo)
  values (auth.uid(), v_tipo,
          left(nullif(trim(p->>'azienda'), ''), 200), left(nullif(trim(p->>'comune'), ''), 100),
          case when (p->>'dipendenti') ~ '^\d{1,6}$' then (p->>'dipendenti')::int end,
          left(nullif(trim(p->>'referente'), ''), 200), left(nullif(trim(p->>'contatto'), ''), 200),
          left(nullif(trim(p->>'evento'), ''), 200), left(nullif(trim(p->>'periodo'), ''), 100), t)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.aggiorna_segnalazione(p_id uuid, p_stato text, p_risposta text default null, p_cliente uuid default null)
returns void
language plpgsql security definer set search_path = public, private as $$
declare v segnalazioni%rowtype;
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  if p_stato not in ('nuova', 'in_carico', 'chiusa') then raise exception 'Stato non valido'; end if;
  select * into v from segnalazioni where id = p_id;
  if v.id is null then raise exception 'Segnalazione non trovata'; end if;
  update segnalazioni set
    stato = p_stato,
    risposta = coalesce(nullif(trim(p_risposta), ''), risposta),
    cliente_id = coalesce(p_cliente, cliente_id),
    gestita_da = auth.uid(),
    gestita_at = now()
  where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- Stato sistema aggiornato
-- ---------------------------------------------------------------------
create or replace function public.stato_sistema() returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'clienti', (select count(*) from clienti where attivo),
    'non_attivi', (select count(*) from clienti where not attivo),
    'utenti', (select count(*) from profili where attivo),
    'aggiornato_at', (select aggiornato_at from elenco_stato where id = 1),
    'file_bytes', (select coalesce(sum(file_byte), 0) from contenuti));
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.crea_profilo() from authenticated;
revoke execute on function private.traccia_cliente() from authenticated;
revoke execute on function private.aggiorna_elenco() from authenticated;
revoke execute on function private.contenuto_aggiornato() from authenticated;
