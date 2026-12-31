-- cambia: public.conta_grupos() · prueba: supabase/staging/sql/20261231_y4tueh_nif1_una_empresa_por_nif_prueba.sql
-- cambia: public.conta_grupo_guardar(uuid,text,uuid[]) · prueba: supabase/staging/sql/20261231_y4tueh_nif1_una_empresa_por_nif_prueba.sql
-- cambia: public.company · prueba: supabase/staging/sql/20261231_y4tueh_nif1_una_empresa_por_nif_prueba.sql
--
-- supabase/migrations/20261231T2100_y4tueh_nif1_una_empresa_por_nif.sql
--
-- NIF1 · UNA EMPRESA, UNA FICHA (Julio, 31/12: «aquí hay duplicados»). En Grupos de empresas salía dos veces la misma empresa, con el mismo N.I.F.: la ficha de
-- trabajo, en la cuenta del cliente, y una copia inactiva que creó el 21/12 «Importar empresa» en la cuenta del despacho. Aquella importación solo miraba si el
-- N.I.F. ya estaba en SU cuenta (company_nif_por_cuenta), y la ficha buena estaba en otra cuenta enlazada con el despacho.
--   1. conta_grupos(): cada N.I.F. se ofrece una vez. Si hay dos fichas, la que lleva los libros; si las dos o ninguna, la activa y, si no, la más antigua.
--      Mientras la ficha buena no tenga libros, el grupo enseña las cifras de la que sí los tiene, y nunca las dos.
--   2. conta_grupo_guardar(): un grupo no admite dos fichas con el mismo N.I.F.: sus informes sumarían dos veces.
--   3. Un disparador en company: no se crea otra ficha (ni se le pone el N.I.F. después) si esa empresa ya está en una cuenta enlazada: la del despacho que la
--      lleva o la del cliente. Dice dónde está. Dentro de la misma cuenta ya lo impedía el índice.
--
-- No escribe en ninguna fila, no une ni borra fichas y no toca cuotas ni cobros. Nada en el camino del pedido. Las dos funciones, con la misma firma y su respaldo.
-- Vuelta atrás: supabase/vuelta-atras/20261231T2100_y4tueh_nif1_una_empresa_por_nif.down.sql

select public._respaldar_funcion('public.conta_grupos()', '20261231T2100_y4tueh_nif1_una_empresa_por_nif');
select public._respaldar_funcion('public.conta_grupo_guardar(uuid,text,uuid[])', '20261231T2100_y4tueh_nif1_una_empresa_por_nif');

-- 1 · Cada N.I.F., una vez en la lista ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_grupos()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_desp uuid := public._conta_mi_despacho();
begin
  if v_desp is null then raise exception 'Los grupos de empresas son de un despacho, y no eres de ninguno.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'puede', public._conta_grupo_escribe(v_desp),
    'grupos', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'nombre', g.nombre, 'empresas', coalesce((
               select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), 'Sin nombre'), 'nif', c.tax_id,
                                                   'estimacion', public._conta_303_estimacion(c.id), 've', public._conta_grupo_ve(v_desp, c.id))
                                order by lower(coalesce(nullif(c.legal_name, ''), c.trade_name)), c.id)
                 from public.conta_grupo_empresas_miembro m join public.company c on c.id = m.company_id where m.grupo_id = g.id), '[]'::jsonb))
             order by lower(g.nombre))
        from public.conta_grupo_empresas g where g.account_id = v_desp), '[]'::jsonb),
    'empresas', coalesce((
      with suyas as (
        select c.id, coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), 'Sin nombre') as nombre, c.tax_id, c.is_active, c.created_at,
               coalesce(public._conta_nif_clave(c.tax_id), c.id::text) as clave,
               count(*) over (partition by coalesce(public._conta_nif_clave(c.tax_id), c.id::text)) as fichas
          from public.company c join public.accounts a on a.id = c.account_id and a.deleted_at is null
         where (c.account_id = v_desp or exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_desp and d.company_id = c.id))
           and public._conta_grupo_ve(v_desp, c.id)
      ), una as (
        select distinct on (s.clave) s.id, s.nombre, s.tax_id
          from suyas s
         order by s.clave, (s.fichas > 1 and exists (select 1 from public.journal_entry j where j.company_id = s.id)) desc, coalesce(s.is_active, true) desc, s.created_at, s.id
      )
      select jsonb_agg(jsonb_build_object('id', u.id, 'nombre', u.nombre, 'nif', u.tax_id) order by lower(u.nombre), u.id) from una u), '[]'::jsonb));
end $$;
comment on function public.conta_grupos() is
  'GRE1 · NIF1 · Los grupos de empresas del despacho de quien entra, con sus empresas, y las que se pueden meter: cada N.I.F. una vez, la ficha que lleva los libros.';
revoke all on function public.conta_grupos() from public, anon;
grant execute on function public.conta_grupos() to authenticated;

-- 2 · Un grupo no lleva dos veces la misma empresa ────────────────────────────────────────────────────────────────────────
create or replace function public.conta_grupo_guardar(p_grupo uuid, p_nombre text, p_empresas uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_desp uuid := public._conta_mi_despacho(); v_id uuid; v_nombre text := btrim(coalesce(p_nombre, '')); v_n int; v_mal text;
begin
  if v_desp is null or not public._conta_grupo_escribe(v_desp) then
    raise exception 'Los grupos los cambia un administrador o un encargado del despacho.' using errcode = '42501';
  end if;
  if v_nombre = '' then raise exception 'Ponle un nombre al grupo.' using errcode = '22023'; end if;
  if length(v_nombre) > 80 then raise exception 'El nombre del grupo es demasiado largo: como mucho, 80 letras.' using errcode = '22023'; end if;
  if exists (select 1 from public.conta_grupo_empresas g where g.account_id = v_desp and lower(btrim(g.nombre)) = lower(v_nombre) and g.id is distinct from p_grupo) then
    raise exception 'Ya hay un grupo que se llama «%».', v_nombre using errcode = '23505';
  end if;
  if p_grupo is null then
    insert into public.conta_grupo_empresas (account_id, nombre, creado_por, cambiado_por) values (v_desp, v_nombre, auth.uid(), auth.uid()) returning id into v_id;
  else
    update public.conta_grupo_empresas set nombre = v_nombre, cambiado_en = now(), cambiado_por = auth.uid()
     where id = p_grupo and account_id = v_desp returning id into v_id;
    if v_id is null then raise exception 'Ese grupo ya no está.' using errcode = 'P0002'; end if;
  end if;
  -- Las que entran: del despacho y a la vista de quien las mete. Las que ya estaban no se vuelven a mirar.
  select string_agg(x::text, ', ') into v_mal from unnest(coalesce(p_empresas, '{}')) x
   where not exists (select 1 from public.conta_grupo_empresas_miembro m where m.grupo_id = v_id and m.company_id = x)
     and not (public._conta_grupo_ve(v_desp, x)
              and (exists (select 1 from public.company c where c.id = x and c.account_id = v_desp)
                   or exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_desp and d.company_id = x)));
  if v_mal is not null then raise exception 'Alguna de esas empresas no es del despacho o no la puedes ver.' using errcode = '42501'; end if;
  -- Quien no ve una empresa del grupo tampoco la saca.
  delete from public.conta_grupo_empresas_miembro m
   where m.grupo_id = v_id and not (m.company_id = any (coalesce(p_empresas, '{}'))) and public._conta_grupo_ve(v_desp, m.company_id);
  insert into public.conta_grupo_empresas_miembro (grupo_id, company_id) select distinct v_id, x from unnest(coalesce(p_empresas, '{}')) x on conflict do nothing;
  -- NIF1 · Dos fichas con el mismo N.I.F. son la misma empresa: sus informes la sumarían dos veces.
  select min(coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), 'Sin nombre')) into v_mal
    from public.conta_grupo_empresas_miembro m join public.company c on c.id = m.company_id
   where m.grupo_id = v_id and public._conta_nif_clave(c.tax_id) is not null
   group by public._conta_nif_clave(c.tax_id) having count(*) > 1 limit 1;
  if v_mal is not null then raise exception '% está dos veces en el grupo, con el mismo N.I.F. Deja marcada solo una.', v_mal using errcode = '22023'; end if;
  select count(*) into v_n from public.conta_grupo_empresas_miembro where grupo_id = v_id;
  return jsonb_build_object('id', v_id, 'texto', case when p_grupo is null then 'Grupo creado: ' else 'Guardado: ' end || v_nombre || ', con '
    || case v_n when 0 then 'ninguna empresa todavía' when 1 then '1 empresa' else v_n || ' empresas' end || '.');
end $$;
comment on function public.conta_grupo_guardar(uuid, text, uuid[]) is
  'GRE1 · NIF1 · Crea un grupo de empresas (sin id) o cambia su nombre y sus empresas, sin repetir N.I.F. Administración y encargados del despacho.';
revoke all on function public.conta_grupo_guardar(uuid, text, uuid[]) from public, anon;
grant execute on function public.conta_grupo_guardar(uuid, text, uuid[]) to authenticated;

-- 3 · No se crea otra ficha de una empresa que ya está en una cuenta enlazada ─────────────────────────────────────────────
create or replace function public._company_nif_en_otra_cuenta()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_clave text := public._conta_nif_clave(new.tax_id); v_nombre text; v_cuenta text;
begin
  if v_clave is null or length(v_clave) < 8 then return new; end if;
  if tg_op = 'UPDATE' and public._conta_nif_clave(old.tax_id) is not distinct from v_clave and old.account_id = new.account_id then return new; end if;
  select coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), 'sin nombre'), a.name into v_nombre, v_cuenta
    from public.company c join public.accounts a on a.id = c.account_id and a.deleted_at is null
   where c.id <> new.id and c.account_id <> new.account_id and public._conta_nif_clave(c.tax_id) = v_clave
     -- La lleva este despacho en la cuenta del cliente, o esta es la cuenta de un cliente y la tiene ya su despacho.
     and (exists (select 1 from public.conta_despacho_empresa d where d.account_id = new.account_id and d.company_id = c.id)
          or exists (select 1 from public.conta_despacho_empresa d join public.company s on s.id = d.company_id where d.account_id = c.account_id and s.account_id = new.account_id))
   order by coalesce(c.is_active, true) desc, c.created_at limit 1;
  if found then
    raise exception 'Esa empresa ya está en Sumied: %, con el N.I.F. %, en la cuenta «%». No se crea otra ficha: trabaja en esa.', v_nombre, v_clave, v_cuenta;
  end if;
  return new;
end $$;
revoke all on function public._company_nif_en_otra_cuenta() from public, anon, authenticated;
comment on function public._company_nif_en_otra_cuenta() is
  'NIF1 · Disparador de company: no deja crear otra ficha con un N.I.F. que ya está en una cuenta enlazada (la del despacho que la lleva o la del cliente).';
create or replace trigger company_nif_en_otra_cuenta before insert or update of tax_id, account_id on public.company
  for each row execute function public._company_nif_en_otra_cuenta();

notify pgrst, 'reload schema';
