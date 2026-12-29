-- =====================================================================
-- WelfareCare · collegamento Smartlead → CRM (solo amministratore)
--   · aziende contattate (nessuna riserva), risposte da valutare,
--     approvazione → "In trattativa" con riserva 12 mesi dalla risposta
--   · non interessate (pausa 12 mesi), opposizioni (mai più), rimbalzi
--   · esclusioni dalle mail: direzionali, richieste degli incaricati,
--     clienti degli incaricati inseriti a mano, non ricontattare
--   · avvisi (es. incaricato che segnala un'azienda contattata)
-- Da eseguire UNA VOLTA, DOPO il 15: SQL Editor → incolla → Run. Si può rieseguire.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Dominio dell'azienda (per riconoscerla nelle mail)
-- ---------------------------------------------------------------------
create or replace function private.dominio_da(t text) returns text
language plpgsql immutable set search_path = '' as $$
declare d text;
begin
  if t is null or trim(t) = '' then return null; end if;
  d := lower(trim(t));
  if position('@' in d) > 0 then d := split_part(d, '@', 2); end if;
  d := regexp_replace(d, '^[a-z]+://', '');
  d := split_part(split_part(split_part(d, '/', 1), '?', 1), ':', 1);
  d := regexp_replace(d, '^www\.', '');
  if d !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$' then return null; end if;
  -- caselle gratuite: non identificano un'azienda
  if d in ('gmail.com','googlemail.com','libero.it','hotmail.com','hotmail.it','outlook.com','outlook.it','live.com','live.it','yahoo.com','yahoo.it',
           'icloud.com','me.com','virgilio.it','alice.it','tin.it','tiscali.it','fastwebnet.it','email.it','aruba.it','pec.it','legalmail.it',
           'msn.com','aol.com','proton.me','protonmail.com','gmx.com','gmx.it','inwind.it','teletu.it','vodafone.it','yahoo.co.uk') then
    return null;
  end if;
  return d;
end $$;

alter table clienti add column if not exists dominio text;
update clienti set dominio = coalesce(private.dominio_da(sito), private.dominio_da(email)) where dominio is null;
create index if not exists clienti_dominio on clienti (dominio);

create or replace function private.clienti_dominio() returns trigger
language plpgsql set search_path = public, private as $$
begin
  new.dominio := coalesce(private.dominio_da(new.dominio), private.dominio_da(new.sito), private.dominio_da(new.email));
  return new;
end $$;
drop trigger if exists clienti_dominio on clienti;
create trigger clienti_dominio before insert or update of dominio, sito, email on clienti
  for each row execute function private.clienti_dominio();

-- ---------------------------------------------------------------------
-- Tabelle (tutte riservate all'amministratore; scrive il server)
-- ---------------------------------------------------------------------
create table if not exists sl_contatti (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  nome text,
  azienda text,
  dominio text,
  campagna_id bigint,
  campagna text,
  passo int,
  ultimo_invio timestamptz,
  stato text not null default 'contattata'
    check (stato in ('contattata', 'da_valutare', 'approvata', 'non_interessata', 'opposizione', 'rimbalzo', 'persona_sbagliata')),
  stato_at timestamptz not null default now(),
  ricontattabile_dal date,
  cliente_id uuid references clienti(id) on delete set null,
  abbinamento text not null default 'nessuno' check (abbinamento in ('nessuno', 'sicuro', 'dubbio', 'diverse')),
  abbinato_tipo text check (abbinato_tipo in ('direzionale', 'incaricato', 'richiesta')),
  abbinato_nome text,
  abbinato_cliente uuid references clienti(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sl_contatti_dominio on sl_contatti (dominio);
create index if not exists sl_contatti_stato on sl_contatti (stato);

create table if not exists sl_risposte (
  id uuid primary key default gen_random_uuid(),
  contatto_id uuid not null references sl_contatti(id) on delete cascade,
  ricevuta_at timestamptz not null,
  testo text,
  categoria text,
  stato text not null default 'da_valutare' check (stato in ('da_valutare', 'approvata', 'scartata', 'non_interessata', 'automatica')),
  decisa_da uuid references profili(id),
  decisa_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists sl_risposte_stato on sl_risposte (stato, ricevuta_at desc);

create table if not exists sl_eventi (
  id bigserial primary key,
  chiave text not null unique,
  tipo text,
  payload jsonb not null,
  esito text,
  ricevuto_at timestamptz not null default now()
);

create table if not exists esclusioni_incaricati (
  id uuid primary key default gen_random_uuid(),
  azienda text not null check (length(trim(azienda)) between 2 and 200),
  dominio text,
  incaricato text,
  nota text,
  created_by uuid references profili(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists avvisi (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  testo text not null,
  link text,
  letto boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists sl_blocchi (
  valore text primary key,
  motivo text,
  aggiunto_at timestamptz not null default now()
);

create table if not exists sl_stato (
  id int primary key default 1 check (id = 1),
  ultimo_sync timestamptz,
  esito_sync text,
  ultimo_riepilogo timestamptz,
  esito_riepilogo text,
  ultimo_evento timestamptz
);
insert into sl_stato (id) values (1) on conflict do nothing;

alter table sl_contatti enable row level security;
alter table sl_risposte enable row level security;
alter table sl_eventi enable row level security;
alter table esclusioni_incaricati enable row level security;
alter table avvisi enable row level security;
alter table sl_blocchi enable row level security;
alter table sl_stato enable row level security;

drop policy if exists sl_contatti_admin on sl_contatti;
drop policy if exists sl_risposte_admin on sl_risposte;
drop policy if exists sl_eventi_admin on sl_eventi;
drop policy if exists esclusioni_admin on esclusioni_incaricati;
drop policy if exists esclusioni_ins on esclusioni_incaricati;
drop policy if exists esclusioni_del on esclusioni_incaricati;
drop policy if exists avvisi_admin on avvisi;
drop policy if exists avvisi_upd on avvisi;
drop policy if exists sl_blocchi_admin on sl_blocchi;
drop policy if exists sl_stato_admin on sl_stato;
create policy sl_contatti_admin on sl_contatti for select using (private.is_admin());
create policy sl_risposte_admin on sl_risposte for select using (private.is_admin());
create policy sl_eventi_admin on sl_eventi for select using (private.is_admin());
create policy esclusioni_admin on esclusioni_incaricati for select using (private.is_admin());
create policy esclusioni_ins on esclusioni_incaricati for insert with check (private.is_admin());
create policy esclusioni_del on esclusioni_incaricati for delete using (private.is_admin());
create policy avvisi_admin on avvisi for select using (private.is_admin());
create policy avvisi_upd on avvisi for update using (private.is_admin()) with check (private.is_admin());
create policy sl_blocchi_admin on sl_blocchi for select using (private.is_admin());
create policy sl_stato_admin on sl_stato for select using (private.is_admin());

create or replace function private.esclusione_dominio() returns trigger
language plpgsql set search_path = public, private as $$
begin
  new.dominio := private.dominio_da(new.dominio);
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end $$;
drop trigger if exists esclusione_dominio on esclusioni_incaricati;
create trigger esclusione_dominio before insert on esclusioni_incaricati
  for each row execute function private.esclusione_dominio();

-- ---------------------------------------------------------------------
-- Abbinamento: è un'azienda già "nostra" o di un incaricato?
-- ---------------------------------------------------------------------
create or replace function private.prima_parola(t text) returns text
language sql immutable set search_path = public, private as $$
  select (select w from unnest(string_to_array(private.norm_nome(t), ' ')) w where length(w) >= 4 limit 1)
$$;

create or replace function private.sl_abbina(p_id uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare
  c sl_contatti%rowtype;
  v_cli uuid; v_nome text; v_tipo text; v_esito text := 'nessuno';
  n text; pp text;
begin
  select * into c from sl_contatti where id = p_id;
  if c.id is null or c.abbinamento = 'diverse' then return; end if;
  n := private.norm_nome(coalesce(c.azienda, ''));
  pp := private.prima_parola(c.azienda);

  -- 1. stesso dominio o stesso nome: sicuro
  select id, ragione_sociale into v_cli, v_nome from clienti
  where attivo and riservata_fino >= private.oggi()
    and ((c.dominio is not null and dominio = c.dominio) or (length(n) >= 3 and private.norm_nome(ragione_sociale) = n))
  limit 1;
  if v_cli is not null then v_tipo := 'direzionale'; v_esito := 'sicuro'; end if;

  if v_tipo is null then
    select azienda into v_nome from esclusioni_incaricati
    where (c.dominio is not null and dominio = c.dominio) or (length(n) >= 3 and private.norm_nome(azienda) = n) limit 1;
    if v_nome is not null then v_tipo := 'incaricato'; v_esito := 'sicuro'; end if;
  end if;

  if v_tipo is null then
    select azienda into v_nome from segnalazioni
    where tipo in ('trattativa', 'informazione') and stato in ('nuova', 'in_carico', 'preventivo_inviato')
      and ((length(n) >= 3 and private.norm_nome(azienda) = n)
           or (c.dominio is not null and private.dominio_da(contatto) = c.dominio))
    limit 1;
    if v_nome is not null then v_tipo := 'richiesta'; v_esito := 'sicuro'; end if;
  end if;

  -- 2. nome simile (stessa prima parola significativa): dubbio
  if v_tipo is null and pp is not null then
    select id, ragione_sociale into v_cli, v_nome from clienti
    where attivo and riservata_fino >= private.oggi() and private.prima_parola(ragione_sociale) = pp limit 1;
    if v_cli is not null then v_tipo := 'direzionale'; v_esito := 'dubbio'; end if;
    if v_tipo is null then
      select azienda into v_nome from esclusioni_incaricati where private.prima_parola(azienda) = pp limit 1;
      if v_nome is not null then v_tipo := 'incaricato'; v_esito := 'dubbio'; end if;
    end if;
  end if;

  update sl_contatti set abbinamento = v_esito, abbinato_tipo = v_tipo, abbinato_nome = v_nome,
    abbinato_cliente = case when v_tipo = 'direzionale' then v_cli end, updated_at = now()
  where id = p_id;

  if v_esito = 'sicuro' and c.abbinamento is distinct from 'sicuro' then
    insert into avvisi (tipo, testo, link)
    values ('contatto_escluso',
            format('Smartlead ha scritto a %s (%s), che risulta %s: %s. Controlla che sia nelle esclusioni.',
                   coalesce(c.azienda, c.email), c.email,
                   case v_tipo when 'direzionale' then 'cliente direzionale' when 'incaricato' then 'cliente di un incaricato' else 'con una richiesta di un incaricato' end,
                   v_nome),
            '/contattate?vista=contattate');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Ricezione eventi da Smartlead (chiamata solo dal server)
-- ---------------------------------------------------------------------
create or replace function private.testo_pulito(t text) returns text
language sql immutable set search_path = '' as $$
  select left(trim(regexp_replace(regexp_replace(regexp_replace(coalesce(t, ''), '<(br|/p|/div)[^>]*>', E'\n', 'gi'), '<[^>]+>', '', 'g'), E'\n{3,}', E'\n\n', 'g')), 5000)
$$;

create or replace function public.sl_ricevi_evento(p jsonb) returns text
language plpgsql security definer set search_path = public, private as $$
declare
  v_tipo text := upper(coalesce(p->>'event_type', p->>'webhook_event', p->>'type', ''));
  v_chiave text := md5(p::text);
  v_email text;
  v_quando timestamptz;
  v_cat text;
  v_testo text;
  v_id uuid;
  v_c sl_contatti%rowtype;
  v_cat_l text;
begin
  insert into sl_eventi (chiave, tipo, payload) values (v_chiave, v_tipo, p) on conflict (chiave) do nothing;
  if not found then return 'duplicato'; end if;
  update sl_stato set ultimo_evento = now() where id = 1;
  if coalesce((p->>'is_test')::boolean, false) then
    update sl_eventi set esito = 'prova' where chiave = v_chiave;
    return 'prova';
  end if;

  v_email := lower(trim(coalesce(p->>'sl_lead_email', p->>'lead_email', p#>>'{lead,email}', p#>>'{lead_data,email}',
                                 case when v_tipo like '%REPLY%' then p->>'from_email' else p->>'to_email' end, p->>'email')));
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    update sl_eventi set esito = 'senza email' where chiave = v_chiave;
    return 'senza email';
  end if;
  begin
    v_quando := coalesce((p->>'event_timestamp')::timestamptz, (p#>>'{reply_message,time}')::timestamptz, (p->>'time_replied')::timestamptz, now());
  exception when others then v_quando := now();
  end;
  if v_quando > now() + interval '1 day' then v_quando := now(); end if;

  insert into sl_contatti (email, nome, azienda, dominio, campagna_id, campagna, passo)
  values (v_email,
          nullif(trim(coalesce(p->>'to_name', concat_ws(' ', p#>>'{lead,first_name}', p#>>'{lead,last_name}'), '')), ''),
          nullif(trim(coalesce(p#>>'{lead,company_name}', p->>'company_name', p#>>'{lead_data,company_name}', '')), ''),
          private.dominio_da(v_email),
          case when (p->>'campaign_id') ~ '^\d{1,15}$' then (p->>'campaign_id')::bigint end,
          left(p->>'campaign_name', 200),
          case when (p->>'sequence_number') ~ '^\d{1,3}$' then (p->>'sequence_number')::int end)
  on conflict (email) do update set
    nome = coalesce(sl_contatti.nome, excluded.nome),
    azienda = coalesce(sl_contatti.azienda, excluded.azienda),
    campagna_id = coalesce(excluded.campagna_id, sl_contatti.campagna_id),
    campagna = coalesce(excluded.campagna, sl_contatti.campagna),
    updated_at = now()
  returning * into v_c;
  if v_c.azienda is null then
    update sl_contatti set azienda = coalesce(dominio, email) where id = v_c.id;
  end if;

  if v_tipo in ('EMAIL_SENT', 'FIRST_EMAIL_SENT') then
    update sl_contatti set ultimo_invio = greatest(coalesce(ultimo_invio, v_quando), v_quando),
      passo = coalesce(case when (p->>'sequence_number') ~ '^\d{1,3}$' then (p->>'sequence_number')::int end, passo)
    where id = v_c.id;

  elsif v_tipo = 'EMAIL_REPLY' then
    v_testo := private.testo_pulito(coalesce(p#>>'{reply_message,text}', p->>'reply_body', p#>>'{reply_message,html}', p->>'preview_text'));
    v_cat := coalesce(p#>>'{lead_category,new_name}', p#>>'{lead_category,name}', p->>'category_name');
    insert into sl_risposte (contatto_id, ricevuta_at, testo, categoria, stato)
    values (v_c.id, v_quando, v_testo, v_cat,
            case when v_c.stato in ('opposizione') then 'scartata'
                 when lower(coalesce(v_cat, '')) in ('out of office', 'sender originated bounce') then 'automatica'
                 when lower(coalesce(v_cat, '')) in ('not interested', 'do not contact') then 'non_interessata'
                 else 'da_valutare' end)
    returning id into v_id;
    update sl_contatti set stato = 'da_valutare', stato_at = now()
    where id = v_c.id and stato in ('contattata') and exists (select 1 from sl_risposte where id = v_id and stato = 'da_valutare');
    if lower(coalesce(v_cat, '')) = 'do not contact' then
      update sl_contatti set stato = 'opposizione', stato_at = now(), ricontattabile_dal = null where id = v_c.id and stato <> 'approvata';
    elsif lower(coalesce(v_cat, '')) = 'not interested' then
      update sl_contatti set stato = 'non_interessata', stato_at = now(), ricontattabile_dal = (private.oggi() + interval '12 months')::date
      where id = v_c.id and stato in ('contattata', 'da_valutare');
    end if;

  elsif v_tipo = 'LEAD_CATEGORY_UPDATED' then
    v_cat := coalesce(p#>>'{lead_category,new_name}', p#>>'{lead_category,name}', p->>'new_category', p->>'category_name');
    v_cat_l := lower(coalesce(v_cat, ''));
    update sl_risposte set categoria = v_cat where id = (select id from sl_risposte where contatto_id = v_c.id order by ricevuta_at desc limit 1);
    if v_cat_l = 'do not contact' then
      update sl_contatti set stato = 'opposizione', stato_at = now(), ricontattabile_dal = null where id = v_c.id and stato <> 'approvata';
      update sl_risposte set stato = 'non_interessata' where contatto_id = v_c.id and stato = 'da_valutare';
    elsif v_cat_l = 'not interested' then
      update sl_contatti set stato = 'non_interessata', stato_at = now(), ricontattabile_dal = (private.oggi() + interval '12 months')::date
      where id = v_c.id and stato in ('contattata', 'da_valutare');
      update sl_risposte set stato = 'non_interessata' where contatto_id = v_c.id and stato = 'da_valutare';
    elsif v_cat_l in ('out of office', 'sender originated bounce') then
      update sl_risposte set stato = 'automatica' where contatto_id = v_c.id and stato = 'da_valutare';
      update sl_contatti set stato = 'contattata', stato_at = now()
      where id = v_c.id and stato = 'da_valutare' and not exists (select 1 from sl_risposte where contatto_id = v_c.id and stato = 'da_valutare');
    elsif v_cat_l = 'wrong person' then
      update sl_contatti set stato = 'persona_sbagliata', stato_at = now() where id = v_c.id and stato in ('contattata', 'da_valutare');
      update sl_risposte set stato = 'scartata' where contatto_id = v_c.id and stato = 'da_valutare';
    end if;

  elsif v_tipo = 'LEAD_UNSUBSCRIBED' then
    update sl_contatti set stato = 'opposizione', stato_at = now(), ricontattabile_dal = null where id = v_c.id and stato <> 'approvata';
    update sl_risposte set stato = 'non_interessata' where contatto_id = v_c.id and stato = 'da_valutare';

  elsif v_tipo = 'EMAIL_BOUNCE' then
    update sl_contatti set stato = 'rimbalzo', stato_at = now() where id = v_c.id and stato in ('contattata');
  end if;

  perform private.sl_abbina(v_c.id);
  update sl_eventi set esito = 'ok' where chiave = v_chiave;
  return 'ok';
end $$;

-- ---------------------------------------------------------------------
-- Decisioni dell'amministratore
-- ---------------------------------------------------------------------
create or replace function public.sl_approva(p_risposta uuid, p_ragione_sociale text default null) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  r sl_risposte%rowtype; c sl_contatti%rowtype;
  v_cli uuid; v_data date; v_nome text; v_desc text;
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  select * into r from sl_risposte where id = p_risposta;
  if r.id is null or r.stato <> 'da_valutare' then raise exception 'Risposta non più da valutare'; end if;
  select * into c from sl_contatti where id = r.contatto_id;
  if c.stato = 'opposizione' then raise exception 'Il contatto si è opposto: non si può portare in trattativa'; end if;
  if c.abbinamento = 'sicuro' and c.abbinato_tipo in ('incaricato', 'richiesta') then
    raise exception 'Azienda di un incaricato (%): non si può riservare alla direzione', c.abbinato_nome;
  end if;
  v_data := least((r.ricevuta_at at time zone 'Europe/Rome')::date, private.oggi());
  v_nome := coalesce(nullif(trim(p_ragione_sociale), ''), c.azienda, c.dominio, c.email);
  v_desc := left(format('Risposta a cold mail del %s di %s <%s>: «%s»', to_char(v_data, 'DD/MM/YYYY'), coalesce(c.nome, 'contatto'), c.email,
                        left(coalesce(r.testo, ''), 700)), 1000);

  select id into v_cli from clienti
  where attivo and ((c.dominio is not null and dominio = c.dominio) or private.norm_nome(ragione_sociale) = private.norm_nome(v_nome))
  limit 1;
  perform set_config('app.fonte', 'smartlead', true);
  if v_cli is null then
    insert into clienti (ragione_sociale, dominio, email, diretto_dal, stato_riserva, ultima_attivita, note, created_by)
    values (left(v_nome, 200), c.dominio, null, v_data, 'trattativa', v_data, 'Da cold mail Smartlead' || coalesce(' (' || c.campagna || ')', ''), auth.uid())
    returning id into v_cli;
    if c.nome is not null then
      insert into referenti_clienti (cliente_id, nome, email) values (v_cli, c.nome, c.email);
    end if;
  end if;
  insert into attivita_clienti (cliente_id, data, descrizione) values (v_cli, v_data, v_desc);

  update sl_risposte set stato = 'approvata', decisa_da = auth.uid(), decisa_at = now() where id = r.id;
  update sl_contatti set stato = 'approvata', stato_at = now(), cliente_id = v_cli where id = c.id;
  insert into registro_attivita (utente_id, azione) values (auth.uid(), 'ha portato in trattativa da Smartlead: ' || v_nome);
  return v_cli;
end $$;

create or replace function public.sl_decidi(p_risposta uuid, p_esito text) returns void
language plpgsql security definer set search_path = public, private as $$
declare r sl_risposte%rowtype;
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  if p_esito not in ('scartata', 'non_interessata') then raise exception 'Scelta non valida'; end if;
  select * into r from sl_risposte where id = p_risposta;
  if r.id is null or r.stato <> 'da_valutare' then raise exception 'Risposta non più da valutare'; end if;
  update sl_risposte set stato = p_esito, decisa_da = auth.uid(), decisa_at = now() where id = r.id;
  if p_esito = 'non_interessata' then
    update sl_contatti set stato = 'non_interessata', stato_at = now(), ricontattabile_dal = (private.oggi() + interval '12 months')::date
    where id = r.contatto_id and stato in ('contattata', 'da_valutare');
  else
    update sl_contatti set stato = 'contattata', stato_at = now()
    where id = r.contatto_id and stato = 'da_valutare'
      and not exists (select 1 from sl_risposte where contatto_id = r.contatto_id and stato = 'da_valutare');
  end if;
end $$;

create or replace function public.sl_risolvi_abbinamento(p_contatto uuid, p_stessa boolean) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Non autorizzato'; end if;
  update sl_contatti set abbinamento = case when p_stessa then 'sicuro' else 'diverse' end, updated_at = now()
  where id = p_contatto and abbinamento = 'dubbio';
end $$;

-- avviso quando un incaricato segnala un'azienda già contattata
create or replace function private.avviso_segnalazione() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare c sl_contatti%rowtype; autore text;
begin
  select * into c from sl_contatti
  where stato <> 'opposizione'
    and ((length(private.norm_nome(new.azienda)) >= 3 and private.norm_nome(azienda) = private.norm_nome(new.azienda))
         or (private.dominio_da(new.contatto) is not null and dominio = private.dominio_da(new.contatto)))
  limit 1;
  if c.id is not null then
    select coalesce(nullif(nome, ''), email) into autore from profili where id = new.utente_id;
    insert into avvisi (tipo, testo, link)
    values ('segnalazione_su_contattata',
            format('%s ha mandato una %s per %s, contattata da Smartlead%s. Senza riserva la trattativa è sua.',
                   autore, case when new.tipo = 'trattativa' then 'richiesta di preventivo' else 'segnalazione' end, new.azienda,
                   coalesce(' (campagna ' || c.campagna || ')', '')),
            '/controllo');
  end if;
  return null;
end $$;
drop trigger if exists avviso_segnalazione on segnalazioni;
create trigger avviso_segnalazione after insert on segnalazioni for each row execute function private.avviso_segnalazione();

-- ---------------------------------------------------------------------
-- Esclusioni da inviare a Smartlead (domini o indirizzi)
-- ---------------------------------------------------------------------
create or replace function public.sl_esclusioni()
returns table (valore text, motivo text)
language sql stable security definer set search_path = public, private as $$
  with x as (
    select dominio as valore, 'Cliente direzionale: ' || ragione_sociale as motivo from clienti
      where attivo and riservata_fino >= private.oggi() and dominio is not null
    union all
    select dominio, 'Cliente di un incaricato: ' || azienda from esclusioni_incaricati where dominio is not null
    union all
    select private.dominio_da(contatto), 'Richiesta di un incaricato: ' || azienda from segnalazioni
      where tipo in ('trattativa', 'informazione') and stato in ('nuova', 'in_carico', 'preventivo_inviato') and private.dominio_da(contatto) is not null
    union all
    select coalesce(dominio, email), 'Non ricontattare (opposizione)' from sl_contatti where stato = 'opposizione'
    union all
    select coalesce(dominio, email), 'Non interessata fino al ' || to_char(ricontattabile_dal, 'DD/MM/YYYY') from sl_contatti
      where stato = 'non_interessata' and ricontattabile_dal > private.oggi()
    union all
    select email, 'Indirizzo inesistente' from sl_contatti where stato in ('rimbalzo', 'persona_sbagliata')
    union all
    select dominio, 'Abbinamento da verificare: ' || coalesce(abbinato_nome, '') from sl_contatti where abbinamento = 'dubbio' and dominio is not null
  )
  select valore, min(motivo) from x
  where valore is not null
    and (private.is_admin() or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') = 'service_role')
  group by valore
  order by valore
$$;

-- ---------------------------------------------------------------------
-- Permessi
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
-- gli eventi li registra solo il server
revoke execute on function public.sl_ricevi_evento(jsonb) from authenticated;
revoke execute on function private.crea_profilo() from authenticated;
revoke execute on function private.traccia_cliente() from authenticated;
revoke execute on function private.aggiorna_elenco() from authenticated;
revoke execute on function private.contenuto_aggiornato() from authenticated;
revoke execute on function private.attivita_prima() from authenticated;
revoke execute on function private.attivita_dopo() from authenticated;
revoke execute on function private.controlla_addendum() from authenticated;
revoke execute on function private.clienti_dominio() from authenticated;
revoke execute on function private.esclusione_dominio() from authenticated;
revoke execute on function private.avviso_segnalazione() from authenticated;
revoke execute on function private.sl_abbina(uuid) from authenticated;
