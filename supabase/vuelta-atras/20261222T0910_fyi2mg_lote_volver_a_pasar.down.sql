-- supabase/vuelta-atras/20261222T0910_fyi2mg_lote_volver_a_pasar.down.sql
-- LOTE22 · La vuelta atrás: los que aún no ha tocado la noche (siguen «pendiente») vuelven a como estaban, en su lote. Los que la noche ya ha
-- vuelto a pasar se quedan como los haya dejado: deshacerlos sería perder facturas ya traídas.
-- cambia: public.conta_alta_bloque_item · prueba: supabase/staging/sql/20261222_fyi2mg_lote_volver_a_pasar_prueba.sql
-- cambia: public.conta_alta_bloque · prueba: supabase/staging/sql/20261222_fyi2mg_lote_volver_a_pasar_prueba.sql
set local lock_timeout = '20s';
do $$
declare
  v_viejo constant uuid := '1d35c380-232b-4cb1-9a5a-f575b3d93ee6'; v_b28 constant uuid := 'b28aa1d5-ad1f-482f-a160-96851b2ea410'; v_acc uuid;
begin
  select account_id into v_acc from public.conta_alta_bloque where id = v_viejo;
  if v_acc is null then return; end if;
  update public.conta_alta_bloque_item set lote_id = v_viejo, estado = 'fallo', causa = 'traer_recibidas_23505', cuenta_freno = false,
         causa_texto = 'No se han podido traer las recibidas y los otros gastos; la empresa sigue en prueba.', actualizado_en = now()
   where account_id = v_acc and codigo in ('713', '735', '847', '17') and estado = 'pendiente' and intentos = 0 and company_id is not null and pasos #>> '{recibidas,sqlstate}' = '23505';
  update public.conta_alta_bloque_item i set lote_id = v_viejo, estado = 'en_prueba', causa = v.causa, noche_cuadre = date '2026-12-22',
         causa_texto = format('No cuadró la primera noche (%s diferencias): se queda en prueba hasta que una persona lo cierre.', v.dif),
         pasos = jsonb_set(jsonb_set(i.pasos, '{ingresos,ok}', 'true'::jsonb), '{recibidas,ok}', 'true'::jsonb),
         cuadre_estado = 'no_cuadra', cuadre_diferencias = v.dif,
         cuadre_id = (select c.id from public.conta_erp10_cuadre c where c.company_id = i.company_id and c.origen = 'noche' and c.noche = date '2026-12-22'), actualizado_en = now()
    from (values ('196', 10, 'cuadre_casillas'), ('392', 26, 'cuadre_casillas'), ('388', 27, 'cuadre_casillas'), ('530', 82, 'cuadre_recibida')) v(codigo, dif, causa)
   where i.account_id = v_acc and i.codigo = v.codigo and i.estado = 'pendiente' and i.intentos = 0 and i.company_id is not null and i.noche_cuadre = date '2026-12-22';
  update public.conta_alta_bloque_item i set causa = 'cuadre_casillas', noche_cuadre = date '2026-12-22', cuadre_estado = 'no_cuadra', cuadre_diferencias = v.dif,
         causa_texto = format('No cuadró la primera noche (%s diferencias): se queda en prueba hasta que una persona lo cierre.', v.dif),
         cuadre_id = (select c.id from public.conta_erp10_cuadre c where c.company_id = i.company_id and c.origen = 'noche' and c.noche = date '2026-12-22'), actualizado_en = now()
    from (values ('160', 18), ('680', 4)) v(codigo, dif)
   where i.lote_id = v_viejo and i.codigo = v.codigo and i.estado = 'en_prueba' and i.cuadre_id is null and i.noche_cuadre > date '2026-12-22';
  update public.conta_alta_bloque_item set lote_id = v_b28, estado = 'fallo', cuenta_freno = false, causa = case when codigo = '1180' then 'erp10_no_existe' else 'erp10_claves' end,
         causa_texto = case when codigo = '1180' then 'ERP10 no encuentra ese código o ese dato.' else 'Faltan o no valen las claves de ERP10 del despacho.' end, actualizado_en = now()
   where account_id = v_acc and lote_id in (v_b28, v_viejo) and codigo in ('1018', '1076', '1180', '1227', '1265') and estado = 'pendiente' and intentos = 0 and company_id is null;
  update public.conta_alta_bloque b set n_items = x.n
    from (select lote_id, count(*)::int n from public.conta_alta_bloque_item where lote_id in (v_viejo, v_b28) group by lote_id) x where b.id = x.lote_id and b.n_items <> x.n;
  -- El lote viejo, acabado si ya no le queda nada por hacer.
  update public.conta_alta_bloque set estado = 'acabado', acabado_en = coalesce(acabado_en, now()) where id = v_viejo and estado in ('esperando', 'en_marcha')
     and not exists (select 1 from public.conta_alta_bloque_item i where i.lote_id = v_viejo and i.estado in ('pendiente', 'en_curso'));
end $$;
