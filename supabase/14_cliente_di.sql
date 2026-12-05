-- =====================================================================
-- WelfareCare · aggiornamento: "Cliente di" (clienti degli incaricati)
-- Da eseguire UNA VOLTA sul progetto Supabase già in uso, DOPO l'11, il 12 e il 13:
-- SQL Editor → New query → incolla tutto il file → Run.
-- Non cancella nessun dato.
-- =====================================================================

drop function if exists public.elenco_clienti_diretti(text, text, text);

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

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.crea_profilo() from authenticated;
revoke execute on function private.traccia_cliente() from authenticated;
revoke execute on function private.aggiorna_elenco() from authenticated;
revoke execute on function private.contenuto_aggiornato() from authenticated;
