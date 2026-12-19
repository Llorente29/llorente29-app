-- supabase/migrations/20261219T0015_crmt2_comunidad_despacho.sql
--
-- T2 · J4 (decisión de Julio, 19/12): la comunidad autónoma de cada despacho, en sus ajustes. Los días hábiles de las
-- plantillas cuentan los festivos nacionales (ES) y los de esa comunidad, más sábados y domingos. SOLO AÑADE: una tabla
-- nueva (una fila por despacho; sin fila, vale ES-MD, como hasta ahora) y funciones nuevas. No toca accounts ni
-- conta_despacho_datos_poner. Quien la lee para calcular es la 0020 (conta_crm_tarea_lanzar).
--
--   · conta_despacho_festivos: account_id (una por cuenta), comunidad (ES-XX, por defecto ES-MD), quién y cuándo.
--     Se lee con la RLS de la cuenta; no tiene política de escritura: solo la escribe conta_despacho_comunidad_poner.
--   · _conta_despacho_comunidades(): las 19 comunidades y ciudades autónomas, con su código ISO 3166-2:ES y los años de
--     festivos cargados de cada una (tax_holiday_year).
--   · conta_despacho_comunidad(cuenta): la de la cuenta y la lista, para el selector.
--   · conta_despacho_comunidad_poner(cuenta, comunidad): solo el administrador del despacho. Regla 8: contesta
--     «Festivos de Comunidad de Madrid.» y, si de esa comunidad no hay festivos cargados, lo dice.
--   · _conta_crm_comunidad_de(cuenta): la que usa el cálculo (ES-MD si no hay fila).
-- Regla 9: todo por account_id y con la cuenta comprobada (42501).

create table if not exists public.conta_despacho_festivos (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  comunidad text not null default 'ES-MD' check (comunidad ~ '^ES-[A-Z]{2}$'),
  cambiado_por uuid default auth.uid(),
  cambiado_at timestamptz not null default now()
);
alter table public.conta_despacho_festivos enable row level security;
revoke all on public.conta_despacho_festivos from public, anon;
revoke insert, update, delete, truncate on public.conta_despacho_festivos from authenticated;
grant select on public.conta_despacho_festivos to authenticated;
do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'public.conta_despacho_festivos'::regclass and polname = 'conta_despacho_festivos_leer') then
    -- Sin «public.» delante a propósito: es la expresión de la política, no una llamada al aplicar (staging-tanda.mjs).
    create policy conta_despacho_festivos_leer on public.conta_despacho_festivos for select to authenticated
      using (account_id = any ((select current_user_account_ids())::uuid[]));
  end if;
end $$;

create or replace function public._conta_despacho_comunidades()
returns table (codigo text, nombre text, cargados integer[], orden integer)
language sql stable set search_path = public as $$
  select c.codigo, c.nombre,
         coalesce((select array_agg(y.year order by y.year) from public.tax_holiday_year y where y.scope = c.codigo), '{}'), c.orden
    from (values
      ('ES-AN', 'Andalucía', 1), ('ES-AR', 'Aragón', 2), ('ES-AS', 'Principado de Asturias', 3), ('ES-IB', 'Illes Balears', 4),
      ('ES-CN', 'Canarias', 5), ('ES-CB', 'Cantabria', 6), ('ES-CL', 'Castilla y León', 7), ('ES-CM', 'Castilla-La Mancha', 8),
      ('ES-CT', 'Cataluña', 9), ('ES-EX', 'Extremadura', 10), ('ES-GA', 'Galicia', 11), ('ES-MD', 'Comunidad de Madrid', 12),
      ('ES-MC', 'Región de Murcia', 13), ('ES-NC', 'Comunidad Foral de Navarra', 14), ('ES-PV', 'País Vasco', 15),
      ('ES-RI', 'La Rioja', 16), ('ES-VC', 'Comunitat Valenciana', 17), ('ES-CE', 'Ceuta', 18), ('ES-ML', 'Melilla', 19)
    ) c (codigo, nombre, orden)
$$;

create or replace function public._conta_crm_comunidad_de(p_cuenta uuid)
returns text language sql stable set search_path = public as $$
  select coalesce((select f.comunidad from public.conta_despacho_festivos f where f.account_id = p_cuenta), 'ES-MD')
$$;

create or replace function public.conta_despacho_comunidad(p_account uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cod text;
begin
  if p_account is null or not coalesce(p_account = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  v_cod := public._conta_crm_comunidad_de(p_account);
  return jsonb_build_object(
    'comunidad', v_cod,
    'nombre', (select c.nombre from public._conta_despacho_comunidades() c where c.codigo = v_cod),
    'elegida', exists (select 1 from public.conta_despacho_festivos f where f.account_id = p_account),
    'opciones', (select jsonb_agg(jsonb_build_object('codigo', c.codigo, 'nombre', c.nombre, 'cargados', to_jsonb(c.cargados)) order by c.orden)
                   from public._conta_despacho_comunidades() c));
end $$;

create or replace function public.conta_despacho_comunidad_poner(p_account uuid, p_comunidad text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; v_antes text; v_txt text;
begin
  if p_account is null or not coalesce(p_account = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'Esa cuenta no es tuya.' using errcode = '42501';
  end if;
  if not public.current_user_es_admin_de(p_account) then
    raise exception 'La comunidad del despacho la cambia su administrador.' using errcode = '42501';
  end if;
  select * into c from public._conta_despacho_comunidades() x where x.codigo = p_comunidad;
  if c.codigo is null then raise exception 'Esa comunidad no existe: %.', coalesce(p_comunidad, 'vacía') using errcode = '22023'; end if;
  -- La que había ELEGIDA (sin fila, ninguna: elegir Madrid la primera vez no es «sin cambios»).
  select f.comunidad into v_antes from public.conta_despacho_festivos f where f.account_id = p_account;
  insert into public.conta_despacho_festivos as f (account_id, comunidad, cambiado_por, cambiado_at)
  values (p_account, c.codigo, auth.uid(), now())
  on conflict (account_id) do update set comunidad = excluded.comunidad, cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;
  v_txt := case when v_antes is not distinct from c.codigo then 'Sin cambios: siguen los festivos de ' || c.nombre || '.' else 'Festivos de ' || c.nombre || '.' end;
  if cardinality(c.cargados) = 0 then
    v_txt := v_txt || ' Aún no hay festivos de ' || c.nombre || ' cargados: las plantillas con días hábiles darán error hasta que se carguen.';
  else
    v_txt := v_txt || ' Cargados: ' || array_to_string(c.cargados, ', ') || '.';
  end if;
  return jsonb_build_object('comunidad', c.codigo, 'nombre', c.nombre, 'cambiada', v_antes is distinct from c.codigo, 'texto', v_txt);
end $$;

revoke all on function public._conta_despacho_comunidades() from public, anon;
revoke all on function public._conta_crm_comunidad_de(uuid) from public, anon;
revoke all on function public.conta_despacho_comunidad(uuid) from public, anon;
revoke all on function public.conta_despacho_comunidad_poner(uuid, text) from public, anon;
grant execute on function public._conta_despacho_comunidades() to authenticated;
grant execute on function public._conta_crm_comunidad_de(uuid) to authenticated;
grant execute on function public.conta_despacho_comunidad(uuid) to authenticated;
grant execute on function public.conta_despacho_comunidad_poner(uuid, text) to authenticated;
