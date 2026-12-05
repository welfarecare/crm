-- =====================================================================
-- WelfareCare · aggiornamento: Clienti direzionali + campo Regione
-- Da eseguire UNA VOLTA sul progetto Supabase già in uso, DOPO l'11 e il 12:
-- SQL Editor → New query → incolla tutto il file → Run.
-- Non cancella nessun dato.
-- =====================================================================

alter table clienti add column if not exists regione text;

drop function if exists public.elenco_clienti_diretti(text, text);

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

create or replace function public.elenco_clienti_diretti(p_testo text default null, p_comune text default null, p_regione text default null)
returns table (id uuid, ragione_sociale text, comune text, provincia text, regione text, piva text, diretto_dal date, nuovo boolean)
language plpgsql stable security definer set search_path = public, private, extensions as $$
declare
  t text := nullif(trim(coalesce(p_testo, '')), '');
  ultima timestamptz;
begin
  if private.mio_ruolo() is null then raise exception 'Non autorizzato'; end if;
  select max(pv.created_at) into ultima from prese_visione pv where pv.utente_id = auth.uid();
  return query
  select c.id, c.ragione_sociale, c.comune, c.provincia, c.regione, c.piva, c.diretto_dal,
         (ultima is not null and c.created_at > ultima)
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

create or replace function public.regioni_clienti_diretti()
returns table (regione text)
language sql stable security definer set search_path = public, private as $$
  select min(c.regione) from clienti c
  where c.attivo and nullif(trim(c.regione), '') is not null and private.mio_ruolo() is not null
  group by public.norm_testo(c.regione)
  order by 1
$$;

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
          note = coalesce(note, nullif(r->>'note', ''))
        where id = v_es.id;
      end if;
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
    end if;
  end loop;

  return jsonb_build_object('nuovi', n_nuovi, 'aggiornati', n_aggiornati, 'non_attivi', n_non_attivi, 'scartati', n_scartati);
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

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.crea_profilo() from authenticated;
revoke execute on function private.traccia_cliente() from authenticated;
revoke execute on function private.aggiorna_elenco() from authenticated;
revoke execute on function private.contenuto_aggiornato() from authenticated;
