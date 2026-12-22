-- supabase/vuelta-atras/20261219T2305_qziz2q_anny_enero_como_gocardless.down.sql
--
-- Vuelta atrás de la 2305: los precios propios de las cuotas y el «sin retención» del servicio de Alamo, como estaban (del respaldo, fila a
-- fila), y fuera el respaldo. Solo toca lo que la tanda escribió.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('public.conta_igualgc_respaldo') is null then return; end if;
  update public.conta_linea l
     set importe_propio = (r.fila ->> 'importe_propio')::numeric, updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_igualgc_respaldo r where r.tabla = 'conta_linea' and l.id = r.clave;
  update public.conta_servicio s set sin_retencion = coalesce((r.fila ->> 'sin_retencion')::boolean, false)
    from public.conta_igualgc_respaldo r where r.tabla = 'conta_servicio' and s.id = r.clave;
  drop table public.conta_igualgc_respaldo;
end $$;
