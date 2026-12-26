-- supabase/migrations/20261226T1930_er9nx9_x36_relacion_una_vez.sql
--
-- TIEMPOS (Julio, 26/12) · «Salida a ERP10 › Mira lo que sale» decía «No se ha podido mirar si el mes cuadra con la relación de cobros y facturas:
-- Está tardando más de lo normal» con QBO y diciembre. conta_x36_del_mes tardaba 4.000 ms con el rol real: llama TRES veces a la misma
-- relación del mes (_conta_x36_relacion → conta_qbo_relacion_del_mes, 1.300 ms cada vez): una para el resumen, otra dentro de _conta_x36_cuadra
-- y otra dentro de _conta_x36_cobros_plan. Con la base algo cargada, pasa de los 8 s del corte.
--
-- Arreglo: dentro de conta_x36_del_mes (que SOLO LEE) la relación se guarda para el resto de la propia llamada, con la empresa y el mes por clave.
-- Mismo resultado, calculado una vez: 4.000 ms → ~1.350 ms. Solo se guarda mientras conta_x36_del_mes la tiene encendida («sumied.x36rel.activa»):
-- las rutas que ESCRIBEN (preparar cobros, etc.) y llaman a _conta_x36_relacion antes y después de escribir siguen calculándola cada vez, como hasta hoy.
-- Quien la pide primero pasa las guardas de conta_qbo_relacion_del_mes (pertenece a la cuenta).
--
-- cambia: public._conta_x36_relacion(uuid,date) · prueba: supabase/staging/sql/20261226_er9nx9_x36_relacion_una_vez_prueba.sql
-- cambia: public.conta_x36_del_mes(uuid,date) · prueba: supabase/staging/sql/20261226_er9nx9_x36_relacion_una_vez_prueba.sql
--   MISMA firma y mismo resultado; respaldo antes, para la vuelta atrás. No toca ningún dato. Nada en el camino del pedido.

select public._respaldar_funcion('public._conta_x36_relacion(uuid,date)', '20261226T1930_er9nx9_x36_relacion_una_vez');
select public._respaldar_funcion('public.conta_x36_del_mes(uuid,date)', '20261226T1930_er9nx9_x36_relacion_una_vez');

create or replace function public._conta_x36_relacion(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v jsonb; v_mes date := date_trunc('month', p_mes)::date; v_clave text := 'sumied.x36rel_' || md5(p_company::text || v_mes::text); v_txt text;
begin
  if to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is null then return null; end if;
  -- TIEMPOS (26/12): la misma relación, una sola vez por petición.
  if current_setting('sumied.x36rel.activa', true) = '1' then
    v_txt := current_setting(v_clave, true);
    if v_txt is not null and v_txt <> '' then return v_txt::jsonb; end if;
  end if;
  execute 'select public.conta_qbo_relacion_del_mes($1, $2)' into v using p_company, v_mes;
  if v is not null and current_setting('sumied.x36rel.activa', true) = '1' then perform set_config(v_clave, v::text, true); end if;
  return v;
end $$;

-- conta_x36_del_mes: el mismo cuerpo, con la relación encendida mientras dura (se apaga al terminar).
create or replace function public.conta_x36_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_c public.company; v_ini date := date_trunc('month', p_mes)::date; v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date; v_res jsonb;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or (auth.uid() is not null and not public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  if v_ini < date '2026-11-01' then return jsonb_build_object('antes_de_noviembre', true); end if;
  perform set_config('sumied.x36rel.activa', '1', true);
  v_res := jsonb_build_object(
    'antes_de_noviembre', false,
    'factura_sumied', exists (select 1 from public._conta_x36_facturas(v_c.id, v_ini)),
    'lo_del_mes', public._conta_x36_lo_del_mes(v_c.id, v_ini),
    'relacion', public._conta_x36_relacion_resumen(public._conta_x36_relacion(v_c.id, v_ini)),
    'hay_relacion', to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is not null,
    'cuadra', public._conta_x36_cuadra(v_c.id, v_ini),
    'por_preparar', (select count(*) from public._conta_x36_cobros_plan(v_c.id, v_ini) x
                      where not exists (select 1 from public.conta_erp10_cobro_asiento a where a.company_id = v_c.id and a.clave = x.clave)),
    'filas', coalesce((select jsonb_agg(jsonb_build_object('clave', a.clave, 'clase', a.clase, 'fecha', a.fecha, 'importe', a.importe, 'nombre', a.nombre,
        'cuenta', a.cuenta, 'concepto', a.concepto, 'pendiente', to_jsonb(a.pendiente), 'nota', a.nota, 'entry_id', a.entry_id,
        'numero', case when e.id is null then null else e.series || '/' || coalesce(e.number::text, '—') end, 'estado', e.status)
        order by cardinality(a.pendiente) > 0 desc, a.fecha, a.clase, a.clave)
      from public.conta_erp10_cobro_asiento a left join public.journal_entry e on e.id = a.entry_id
     where a.company_id = v_c.id and a.account_id = v_c.account_id and a.fecha >= v_ini and a.fecha < v_fin), '[]'::jsonb));
  perform set_config('sumied.x36rel.activa', '', true);
  return v_res;
end $$;
