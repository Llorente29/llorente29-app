-- supabase/vuelta-atras/20261224T1430_x0jylo_cf8_qbo_cuotas_a_su_ficha.down.sql
--
-- Vuelta atrás de la 1430 (CF8): las 25 cuotas, los 14 precios y las 25 anotaciones, a la ficha y las fechas que tenían (del respaldo, fila a
-- fila), y fuera el respaldo. Solo toca las columnas que la tanda escribió.
-- sin prueba con datos: staging no tiene a QBO (la tanda para por su guarda sin escribir respaldo) y la vuelta atrás sale sin hacer nada; se ensayó en local con los mismos ids.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('public.conta_cf8_respaldo') is null then return; end if;
  perform set_config('conta.cuota_tanda', 'CF8 · vuelta atrás', true);
  update public.conta_tarifa t set party_id = (r.fila ->> 'party_id')::uuid, hasta = (r.fila ->> 'hasta')::date
    from public.conta_cf8_respaldo r where r.tabla = 'conta_tarifa' and t.id = r.clave::uuid;
  update public.conta_linea l
     set party_id = (r.fila ->> 'party_id')::uuid, hasta = (r.fila ->> 'hasta')::date,
         updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_cf8_respaldo r where r.tabla = 'conta_linea' and l.id = r.clave::uuid;
  update public.conta_gc_importacion i set party_id = (r.fila ->> 'party_id')::uuid
    from public.conta_cf8_respaldo r where r.tabla = 'conta_gc_importacion' and i.suscripcion_gc_id = r.clave and i.company_id = (r.fila ->> 'company_id')::uuid;
  drop table public.conta_cf8_respaldo;
end $$;
