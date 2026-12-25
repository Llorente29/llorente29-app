-- supabase/vuelta-atras/20261225T1100_o5r0qs_txc1_textos_de_las_cuotas.down.sql
--
-- Vuelta atrás de la 1100 (TXC1): las 36 cuotas, los 33 precios y los 5 nombres, como estaban (del respaldo, fila a fila), y fuera el respaldo.
-- Solo toca las columnas que la tanda escribió. Si alguien ha cambiado después otra cosa de esas filas, se queda.
-- sin prueba con datos: staging no tiene a QBO ni a Anny (la tanda para por su guarda sin escribir respaldo) y la vuelta atrás sale sin hacer nada; se ensayó en local con los mismos servicios y clientes inventados.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('public.conta_txc1_respaldo') is null then return; end if;
  perform set_config('conta.cuota_tanda', 'TXC1 · vuelta atrás', true);
  update public.conta_tarifa t set servicio_id = (r.fila ->> 'servicio_id')::uuid
    from public.conta_txc1_respaldo r where r.tabla = 'conta_tarifa' and t.id = r.clave::uuid;
  update public.conta_linea l
     set servicio_id = (r.fila ->> 'servicio_id')::uuid, detalle = r.fila ->> 'detalle', empleado_nombre = r.fila ->> 'empleado_nombre',
         updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_txc1_respaldo r where r.tabla = 'conta_linea' and l.id = r.clave::uuid;
  update public.conta_servicio s set nombre = r.fila ->> 'nombre'
    from public.conta_txc1_respaldo r where r.tabla = 'conta_servicio' and s.id = r.clave::uuid;
  drop table public.conta_txc1_respaldo;
end $$;
