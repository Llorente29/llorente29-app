-- supabase/migrations/20261226T1945_er9nx9_x36_relacion_limpiar.sql
--
-- TIEMPOS · Seguimiento de la 1930 (revisión Opus): conta_x36_del_mes enciende la relación guardada y la apaga al terminar, pero no borraba lo
-- guardado. Por PostgREST (una petición = una transacción) no pasa, pero en una MISMA transacción leer → escribir → leer daría la relación vieja
-- (las pruebas de staging x36 lo hacen). Ahora, al encender, borra lo guardado de esa empresa y mes. Mismo resultado.
--
-- cambia: public.conta_x36_del_mes(uuid,date) · prueba: supabase/staging/sql/20261226_er9nx9_x36_relacion_una_vez_prueba.sql
--   MISMA firma; respaldo antes. No toca ningún dato. Nada en el camino del pedido.

select public._respaldar_funcion('public.conta_x36_del_mes(uuid,date)', '20261226T1945_er9nx9_x36_relacion_limpiar');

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
  -- Al encender, se borra lo guardado de otra lectura de esta misma transacción (leer → escribir → leer no da la relación vieja).
  perform set_config('sumied.x36rel_' || md5(v_c.id::text || v_ini::text), '', true);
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
