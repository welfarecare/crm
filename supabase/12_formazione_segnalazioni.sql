-- =====================================================================
-- WelfareCare · aggiornamento: Formazione, Segnalazioni, "Seguito da"
-- Da eseguire UNA VOLTA sul progetto Supabase già in uso, DOPO lo script 11:
-- SQL Editor → New query → incolla tutto il file → Run.
-- Non cancella nessun dato.
-- =====================================================================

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
