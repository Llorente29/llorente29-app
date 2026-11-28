-- supabase/migrations/20261128T1756_r23_facturar_con_sumied.sql
-- cambia: public.conta_gestoria_ajustes · prueba: supabase/staging/sql/20261128_r23_facturar_con_sumied_prueba.sql
--
-- R23 · PR 1 (Julio, 28/11): QBO deja VERI*FACTU en Cegid y, desde el día que Julio diga, sus facturas las emite Sumied,
-- siguiendo la numeración que QBO ya lleva en Cegid. Este fichero solo deja lista la numeración y el interruptor; emitir
-- llega en el PR 3, y mientras el interruptor esté apagado no cambia nada.
--   1. conta_gestoria_ajustes (AÑADE): factura_sumied_desde (el interruptor «Facturar con Sumied (Cegid ya no factura)», con
--      su fecha: vacío = apagado), y quién y cuándo lo cambió.
--   2. _conta_cegid_ultimo (AÑADE): el último número de una serie en Cegid en un ejercicio, de lo leído (conta_cegid_factura).
--   3. conta_numeracion_sumied (AÑADE, solo lee): por cada serie de QBO, el último número en Cegid, el último en Sumied, el
--      siguiente («2026/1/2750») y si Cegid va por delante. Si va por delante, no se puede emitir nada en esa serie.
--   4. conta_facturar_con_sumied (AÑADE): encender (con la fecha) o apagar. Al encender, cada serie que Cegid tiene en ese
--      ejercicio queda en Sumied con el formato «{año}/{serie}/{número}» y su contador en el último número de Cegid: el
--      siguiente es el de Cegid + 1. Si Sumied ya iba por delante (ha emitido), se queda el de Sumied. Solo un
--      administrador o un encargado de la cuenta.
-- La numeración, sin huecos ni repetidos: la da el contador de siempre (customer_invoice_counter), que conta_venta_emitir
-- mueve con un solo «insert … on conflict do update» por factura: dos emisiones a la vez se esperan en la fila y cada una
-- coge el suyo. No cambia ninguna fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261128T1756_r23_facturar_con_sumied.down.sql

-- 1 · El interruptor ------------------------------------------------------------------------------------------------------------
alter table public.conta_gestoria_ajustes add column if not exists factura_sumied_desde date;
alter table public.conta_gestoria_ajustes add column if not exists factura_sumied_at timestamptz;
alter table public.conta_gestoria_ajustes add column if not exists factura_sumied_por text;
comment on column public.conta_gestoria_ajustes.factura_sumied_desde is
  'R23 · «Facturar con Sumied (Cegid ya no factura)»: desde qué día emite Sumied las facturas de la empresa, con la numeración de Cegid. Vacío: apagado (factura Cegid, como hasta hoy).';
comment on column public.conta_gestoria_ajustes.factura_sumied_at is 'R23 · Cuándo se encendió o apagó por última vez «Facturar con Sumied».';
comment on column public.conta_gestoria_ajustes.factura_sumied_por is 'R23 · Quién encendió o apagó por última vez «Facturar con Sumied».';

-- 2 · El último número de Cegid ------------------------------------------------------------------------------------------------
create or replace function public._conta_cegid_ultimo(p_company uuid, p_ejercicio int, p_serie text)
returns int language sql stable security definer set search_path = public as $$
  select max(f.codigo) from public.conta_cegid_factura f
   where f.company_id = p_company and f.ejercicio = p_ejercicio and f.serie = p_serie
$$;
revoke all on function public._conta_cegid_ultimo(uuid, int, text) from public, anon, authenticated;

-- 3 · Cómo va la numeración (solo lee) ----------------------------------------------------------------------------------------
create or replace function public.conta_numeracion_sumied(p_company uuid, p_ejercicio int default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_aj public.conta_gestoria_ajustes; v_anio int; v_series jsonb := '[]'::jsonb; s record;
  v_cegid int; v_sumied int; v_sig int; v_formato text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into v_aj from public.conta_gestoria_ajustes where company_id = p_company;
  v_anio := coalesce(p_ejercicio, extract(year from coalesce(v_aj.factura_sumied_desde, (now() at time zone 'Europe/Madrid')::date))::int);
  for s in
    select x.serie from (
      select distinct f.serie from public.conta_cegid_factura f where f.company_id = p_company and f.ejercicio = v_anio
      union
      select i.code from public.invoice_series i where i.company_id = p_company and i.is_active and i.formato = '{año}/{serie}/{número}'
    ) x order by case when x.serie ~ '^[0-9]+$' then x.serie::int end nulls last, x.serie
  loop
    v_cegid := public._conta_cegid_ultimo(p_company, v_anio, s.serie);
    select c.last_number into v_sumied from public.customer_invoice_counter c
     where c.company_id = p_company and c.series_code = s.serie and c.fiscal_year = v_anio;
    select i.formato into v_formato from public.invoice_series i where i.company_id = p_company and i.code = s.serie and i.is_active;
    v_sig := coalesce(v_sumied, v_cegid, 0) + 1;
    v_series := v_series || jsonb_build_object(
      'serie', s.serie,
      'ultimo_cegid', v_cegid,
      'ultimo_sumied', v_sumied,
      'siguiente', v_sig,
      'siguiente_texto', v_anio || '/' || s.serie || '/' || v_sig,
      'con_formato', v_formato is not null,
      'cegid_por_delante', v_cegid is not null and v_cegid > coalesce(v_sumied, v_cegid));
  end loop;
  return jsonb_build_object(
    'encendido', v_aj.factura_sumied_desde is not null,
    'desde', v_aj.factura_sumied_desde,
    'quien', v_aj.factura_sumied_por,
    'cuando', v_aj.factura_sumied_at,
    'ejercicio', v_anio,
    'series', v_series,
    'cegid_leido_at', (select max(f.leido_at) from public.conta_cegid_factura f where f.company_id = p_company and f.ejercicio = v_anio));
end $$;
revoke all on function public.conta_numeracion_sumied(uuid, int) from public, anon;
grant execute on function public.conta_numeracion_sumied(uuid, int) to authenticated;

-- 4 · Encender o apagar --------------------------------------------------------------------------------------------------------
create or replace function public.conta_facturar_con_sumied(p_company uuid, p_encender boolean, p_desde date default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_anio int; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); s record; v_n int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia quién factura.' using errcode = '42501';
  end if;
  if not p_encender then
    insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde, factura_sumied_at, factura_sumied_por, updated_at, updated_by_name)
    values (p_company, v_cuenta, null, now(), v_quien, now(), v_quien)
    on conflict (company_id) do update set factura_sumied_desde = null, factura_sumied_at = now(), factura_sumied_por = v_quien,
      updated_at = now(), updated_by_name = v_quien;
    return public.conta_numeracion_sumied(p_company);
  end if;
  if p_desde is null then raise exception 'Falta desde qué día factura Sumied.' using errcode = '22023'; end if;
  v_anio := extract(year from p_desde)::int;
  -- Cada serie que Cegid tiene en ese ejercicio: con el formato de QBO y su contador en el último número de Cegid.
  for s in select f.serie, max(f.codigo) ultimo from public.conta_cegid_factura f
            where f.company_id = p_company and f.ejercicio = v_anio group by f.serie loop
    if s.serie !~ '^[A-Z0-9][A-Z0-9-]{0,9}$' then
      raise exception 'La serie «%» de Cegid no se puede usar como serie de Sumied.', s.serie using errcode = '22023';
    end if;
    insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_default, is_active, formato)
    values (v_cuenta, p_company, s.serie, 'Serie ' || s.serie, 'invoice', 6, true, s.ultimo + 1, false, true, '{año}/{serie}/{número}')
    on conflict (company_id, code) do update set formato = '{año}/{serie}/{número}', reset_yearly = true, is_active = true,
      starts_at = excluded.starts_at;
    insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
    values (p_company, v_cuenta, s.serie, v_anio, s.ultimo)
    on conflict (company_id, series_code, fiscal_year) do update
      set last_number = greatest(public.customer_invoice_counter.last_number, excluded.last_number);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    raise exception 'No hay facturas de Cegid leídas del %: lee Cegid antes de encenderlo, para saber por qué número va cada serie.', v_anio
      using errcode = '22023';
  end if;
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde, factura_sumied_at, factura_sumied_por, updated_at, updated_by_name)
  values (p_company, v_cuenta, p_desde, now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set factura_sumied_desde = p_desde, factura_sumied_at = now(), factura_sumied_por = v_quien,
    updated_at = now(), updated_by_name = v_quien;
  return public.conta_numeracion_sumied(p_company, v_anio);
end $$;
revoke all on function public.conta_facturar_con_sumied(uuid, boolean, date, text) from public, anon;
grant execute on function public.conta_facturar_con_sumied(uuid, boolean, date, text) to authenticated;
