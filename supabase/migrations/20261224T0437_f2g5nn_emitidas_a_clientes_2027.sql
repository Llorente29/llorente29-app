-- supabase/migrations/20261224T0437_f2g5nn_emitidas_a_clientes_2027.sql
-- cambia: public.conta_emisor_a_clientes · prueba: supabase/staging/sql/20261224_f2g5nn_emitidas_a_clientes_2027_prueba.sql
--
-- EMC6 · Las facturas que emite el despacho siguen pasando solas a los libros de cada cliente todo 2027. Julio, el 23/12: «Sí, todo 2027».
-- Solo cambia la fecha final de los dos emisores (QBO y la autónoma), que acababa el 31/12/2026. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0437_f2g5nn_emitidas_a_clientes_2027.down.sql
do $$
declare n int;
begin
  -- En una base sin estos emisores (staging) no hay nada que hacer.
  if not exists (select 1 from public.conta_emisor_a_clientes where company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')) then return; end if;
  update public.conta_emisor_a_clientes set hasta = '2027-12-31'
   where company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and hasta in ('2026-12-31', '2027-12-31');
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'EMC6: esperaba 2 emisores y hay %', n; end if;
end $$;
