-- supabase/migrations/20261210T1400_f27_numerar_con_erp10_leido.sql
--
-- F27 · Antes de emitir, Sumied vuelve a leer ERP10 (Julio, 10/12). El 10/12 QBO hizo en ERP10, a mano y fuera de Sumied, la
-- rectificativa 2026/2/37. Sumied tenía la serie 2 de QBO lista para empezar en la 37: su primera rectificativa la habría
-- repetido. Decisiones de Julio (10/12): Sumied emite las rectificativas de QBO en la SERIE 2, siguiendo la numeración de
-- ERP10 (la siguiente sería la 2/38), con la misma regla de lectura fresca que «Facturar el mes» (R23g): no emite con una
-- lectura de la facturación de ERP10 de más de 30 minutos.
--
-- SOLO AÑADE: dos funciones internas nuevas. No cambia nada de lo que existe; las usan la 1401 (corregir y emitir).
--   · _conta_qbo_serie_rectificativas(empresa): la serie de las rectificativas de una empresa que numera como QBO: la «2», si
--     la empresa la tiene activa con la numeración de QBO («{año}/{serie}/{número}») y está conectada con la facturación de
--     ERP10 (el conector «diezrec» con su código de empresa). Si no, null: sus rectificativas siguen en la «R» de siempre.
--   · _conta_qbo_numerar_leido(empresa, serie, año): el siguiente número de esa serie, justo al emitir, con el cerrojo de la
--     serie: el mayor de lo que dice ERP10 (lo leído entero y lo leído ahora), de lo que tiene Sumied en esa serie (lo emitido
--     y lo traído de ERP10, «2» y «20262»), del contador y del «empieza en» de la serie, más uno. Sin una lectura de ERP10 de
--     esa serie en los últimos 30 minutos, no numera y lo dice (hint leer_cegid, como conta_qbo_emision_pedir).
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261210T1400_f27_numerar_con_erp10_leido.down.sql

create or replace function public._conta_qbo_serie_rectificativas(p_company uuid)
returns text language sql stable security definer set search_path = public as $$
  select '2'::text
   where exists (select 1 from public.invoice_series s
                  where s.company_id = p_company and s.code = '2' and s.is_active and s.formato = '{año}/{serie}/{número}')
     and exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id
                  where c.code = 'diezrec' and ac.scope = 'company' and ac.company_id = p_company
                    and coalesce(btrim(ac.external_account_id), '') <> '')
$$;
comment on function public._conta_qbo_serie_rectificativas(uuid) is
  'F27 · La serie de las rectificativas de una empresa que numera como QBO y está conectada con la facturación de ERP10: «2». Si no, null (la «R» de siempre).';
revoke all on function public._conta_qbo_serie_rectificativas(uuid) from public, anon, authenticated;

create or replace function public._conta_qbo_numerar_leido(p_company uuid, p_serie text, p_anio int)
returns int language plpgsql security definer set search_path = public as $$
declare v_lei timestamptz; v_erp10 int; v_sumied int; v_cont int; v_empieza int; v_num int; v_cuenta uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_numerar:' || p_company::text || ':' || p_serie || ':' || p_anio, 0));
  select leido_at into v_lei from public.conta_cegid_serie_leida where company_id = p_company and ejercicio = p_anio and serie = p_serie;
  if v_lei is null or v_lei < now() - interval '30 minutes' then
    raise exception 'Antes de emitir, Sumied vuelve a leer de ERP10 la última factura de la serie %: pulsa «Emitir» otra vez.', p_serie
      using errcode = '23514', hint = 'leer_cegid';
  end if;
  v_erp10 := coalesce(public._conta_qbo_ultimo_cegid(p_company, p_anio, p_serie), 0);
  -- Lo de Sumied en esa serie: lo emitido aquí («2») y lo traído de ERP10 («20262»).
  select max(number) into v_sumied from public.customer_invoice
   where company_id = p_company and fiscal_year = p_anio and series_code in (p_serie, p_anio::text || p_serie) and status <> 'borrador';
  select last_number into v_cont from public.customer_invoice_counter where company_id = p_company and series_code = p_serie and fiscal_year = p_anio;
  select starts_at into v_empieza from public.invoice_series where company_id = p_company and code = p_serie and is_active;
  v_num := greatest(v_erp10, coalesce(v_sumied, 0), coalesce(v_cont, 0), coalesce(v_empieza, 1) - 1) + 1;
  select account_id into v_cuenta from public.company where id = p_company;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (p_company, v_cuenta, p_serie, p_anio, v_num)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = excluded.last_number;
  return v_num;
end $$;
comment on function public._conta_qbo_numerar_leido(uuid, text, int) is
  'F27 · El siguiente número de una serie de QBO al emitir: el mayor de ERP10 (leído hace menos de 30 minutos), de Sumied (emitido y traído), del contador y del «empieza en», más uno.';
revoke all on function public._conta_qbo_numerar_leido(uuid, text, int) from public, anon, authenticated;
