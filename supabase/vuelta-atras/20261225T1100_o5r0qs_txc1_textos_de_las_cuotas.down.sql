-- supabase/vuelta-atras/20261225T1100_o5r0qs_txc1_textos_de_las_cuotas.down.sql
--
-- Vuelta atrás de la 1100 (TXC1): las 36 cuotas, los 33 precios y los 5 nombres, como estaban (del respaldo, fila a fila), y fuera el respaldo.
-- Solo toca las columnas que la tanda escribió. Si alguna cuota cambiara de importe en algún mes (por ejemplo, porque después se le puso un precio
-- nuevo en el servicio de la lista) o hay precios nuevos en conta_precio, para sin cambiar nada y el respaldo se queda.
-- sin prueba con datos: staging no tiene a QBO ni a Anny (la tanda para por su guarda sin escribir respaldo) y la vuelta atrás sale sin hacer nada; se ensayó en local con los mismos servicios y clientes inventados.
set local lock_timeout = '20s';
do $$
declare v_n int;
begin
  if to_regclass('public.conta_txc1_respaldo') is null then return; end if;
  perform set_config('conta.cuota_tanda', 'TXC1 · vuelta atrás', true);
  select count(*) into v_n from public.conta_precio p
   where p.servicio_id in (select (r.fila ->> 'servicio_id')::uuid from public.conta_txc1_respaldo r where r.tabla = 'conta_linea'
                           union select l.servicio_id from public.conta_linea l join public.conta_txc1_respaldo r on r.tabla = 'conta_linea' and l.id = r.clave::uuid);
  if v_n > 0 then raise exception 'txc1: hay % precios nuevos en conta_precio; no se vuelve atrás sin mirarlos.', v_n; end if;
  create temporary table txc1_vuelta on commit drop as
    select l.id, m.mes::date as mes, public.conta_linea_al_mes(l.id, m.mes::date) as vale
      from public.conta_txc1_respaldo r join public.conta_linea l on r.tabla = 'conta_linea' and l.id = r.clave::uuid
     cross join generate_series(date '2026-12-01', date '2027-12-01', interval '1 month') m(mes);
  update public.conta_tarifa t set servicio_id = (r.fila ->> 'servicio_id')::uuid
    from public.conta_txc1_respaldo r where r.tabla = 'conta_tarifa' and t.id = r.clave::uuid;
  update public.conta_linea l
     set servicio_id = (r.fila ->> 'servicio_id')::uuid, detalle = r.fila ->> 'detalle', empleado_nombre = r.fila ->> 'empleado_nombre',
         updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_txc1_respaldo r where r.tabla = 'conta_linea' and l.id = r.clave::uuid;
  update public.conta_servicio s set nombre = r.fila ->> 'nombre'
    from public.conta_txc1_respaldo r where r.tabla = 'conta_servicio' and s.id = r.clave::uuid;
  select count(*) into v_n from txc1_vuelta a where public.conta_linea_al_mes(a.id, a.mes) is distinct from a.vale;
  if v_n > 0 then raise exception 'txc1: al volver atrás cambiarían % importes de cuotas; no se cambia nada.', v_n; end if;
  drop table public.conta_txc1_respaldo;
end $$;
