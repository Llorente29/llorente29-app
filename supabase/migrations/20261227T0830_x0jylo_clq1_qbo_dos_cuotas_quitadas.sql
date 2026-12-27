-- supabase/migrations/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.sql
-- cambia: public.conta_linea · prueba: supabase/staging/sql/20261227_clq1_qbo_dos_cuotas_quitadas_prueba.sql
--
-- CLQ1 · QBO: dos cuotas que GoCardless ya no cobra y que la lectura no puede cerrar sola (Julio, 25/12: sí a quitarlas las dos; el equipo las canceló
-- en GoCardless el 26/12). Las otras diez de esa lista las cerró la lectura del 27/12. Mientras sigan abiertas, Sumied da en enero 36,30 € de más
-- (24,20 + 12,10) y no se puede aprobar enero de QBO.
--   · La de 24,20 €: su cliente de GoCardless no está atado a una ficha. Se cierra en diciembre de 2026, como hace la lectura.
--   · La de 12,10 €: empieza en enero de 2027, así que no hay mes en que cerrarla: nunca llegó a cobrarse. Se quita (queda entera en conta_gestoria_cambio).
-- No toca GoCardless, cobros, recibos ni facturas; nada va a clientes. Sin nombres: el repositorio es público (T11).
--
-- LA GUARDA: cada cuota, abierta y como se midió, y su suscripción, cancelada. Si algo no está así, para sin cambiar nada. Aplicada ya, no se repite.
-- Vuelta atrás: supabase/vuelta-atras/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.down.sql
do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_cierra constant uuid := 'df8ad7af-98cc-4702-9624-3a93e301d28e';
  v_quita constant uuid := '29c77d7c-7ec7-4ac3-8fa0-7700bc9a65bf';
  v_quien constant text := 'Quitada en GoCardless (Julio 25/12, CLQ1)';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_qbo) then raise notice 'clq1: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_linea where id = v_cierra and updated_by_name = v_quien) then raise notice 'clq1: ya aplicada; no se repite.'; return; end if;

  perform 1 from public.conta_linea where id in (v_cierra, v_quita) for update;
  select count(*) into v_n from public.conta_linea l join public.conta_gc_suscripcion s on s.company_id = l.company_id and s.gc_id = l.suscripcion_gc_id
   where l.company_id = v_qbo and l.tipo = 'cuota' and l.hasta is null and s.estado = 'cancelled'
     and ((l.id = v_cierra and l.suscripcion_gc_id = 'SB01K4BEPP54Q6' and l.desde = '2025-10-01' and s.importe = 24.20)
       or (l.id = v_quita and l.suscripcion_gc_id = 'SB01M350QDV8YXKV384BB321AJSZ' and l.desde = '2027-01-01' and s.importe = 12.10));
  if v_n <> 2 then raise exception 'clq1: solo % de las 2 cuotas están como se midieron; no se cambia nada.', v_n; end if;
  if to_regclass('public.conta_linea_precio_mes') is not null then  -- es del 26/12: puede no estar aún en staging
    if exists (select 1 from public.conta_linea_precio_mes where linea_id = v_quita) then raise exception 'clq1: la de 12,10 tiene un precio de un mes; no se cambia nada.'; end if;
  end if;

  update public.conta_linea set hasta = '2026-12-01', updated_at = now(), updated_by_name = v_quien where id = v_cierra and company_id = v_qbo;
  update public.conta_linea set updated_at = now(), updated_by_name = v_quien where id = v_quita and company_id = v_qbo;
  delete from public.conta_linea where id = v_quita and company_id = v_qbo;

  if (select count(*) from public.conta_gestoria_cambio where registro_id = v_quita and accion = 'borrado' and antes->>'updated_by_name' = v_quien and cuando = now()) <> 1 then
    raise exception 'clq1: la cuota quitada no ha quedado guardada; no se cambia nada.'; end if;
  raise notice 'clq1: una cuota cerrada en diciembre y otra quitada antes de empezar.';
end $$;
