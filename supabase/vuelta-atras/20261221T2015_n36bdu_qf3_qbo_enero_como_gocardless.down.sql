-- supabase/vuelta-atras/20261221T2015_n36bdu_qf3_qbo_enero_como_gocardless.down.sql
--
-- Vuelta atrás de la 2015 (QF3): las seis cuotas como estaban (precio propio, hasta y quién las tocó, del respaldo fila a fila), fuera las dos
-- cuotas nuevas, y fuera el respaldo. Solo toca lo que la tanda escribió.
-- sin prueba con datos: staging no tiene a QBO (la tanda para por su guarda sin escribir respaldo) y la vuelta atrás sale sin hacer nada; se ensayó en producción en una transacción revertida.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('public.conta_qf3_respaldo') is null then return; end if;
  perform set_config('conta.cuota_tanda', 'QF3 · vuelta atrás', true);
  update public.conta_linea l
     set importe_propio = (r.fila ->> 'importe_propio')::numeric, hasta = (r.fila ->> 'hasta')::date,
         updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_qf3_respaldo r where r.tabla = 'conta_linea' and not r.nueva and l.id = r.clave;
  delete from public.conta_linea l using public.conta_qf3_respaldo r where r.tabla = 'conta_linea' and r.nueva and l.id = r.clave;
  drop table public.conta_qf3_respaldo;
end $$;
