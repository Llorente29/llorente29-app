-- scripts/conta/produccion/cuentas/claude-project-thread-fyi2mg.sql
--
-- LOTE22 (0900 y 0910) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Entre la foto de antes y la de después solo se mueve esto: los dos lotes del alta en bloque de ese despacho (713, 735, 847, 17, 196, 392,
-- 388 y 530 pasan al abierto como «pendiente»; 1018, 1076, 1180, 1227 y 1265, de «fallo» a «pendiente»), una fila más de retención de serie y
-- un grupo de gastos más. Las facturas, las empresas en Sumied y las que están en salida real NO cambian. Registros públicos: solo recuentos.
select clave, valor from (
  -- quieta: el alta en bloque solo corre de 00:00 a 02:45 de Madrid; de día estos lotes no se mueven
  select 1 o, 'lote ' || left(i.lote_id::text, 8) || ' · ' || i.estado clave, count(*)::text valor
    from public.conta_alta_bloque_item i where i.lote_id in ('1d35c380-232b-4cb1-9a5a-f575b3d93ee6', 'b28aa1d5-ad1f-482f-a160-96851b2ea410') group by i.lote_id, i.estado
  union all
  -- quieta: el alta en bloque solo corre de 00:00 a 02:45 de Madrid; de día estos lotes no se mueven
  select 2, 'lote ' || left(b.id::text, 8) || ' · ítems que dice / que tiene', b.n_items || ' / ' || (select count(*) from public.conta_alta_bloque_item i where i.lote_id = b.id)
    from public.conta_alta_bloque b where b.id in ('1d35c380-232b-4cb1-9a5a-f575b3d93ee6', 'b28aa1d5-ad1f-482f-a160-96851b2ea410')
  union all
  -- quieta: el alta en bloque solo corre de 00:00 a 02:45 de Madrid; de día estos lotes no se mueven
  select 3, 'lotes · ítems de los dos, en total (no cambia)', count(*)::text from public.conta_alta_bloque_item i where i.lote_id in ('1d35c380-232b-4cb1-9a5a-f575b3d93ee6', 'b28aa1d5-ad1f-482f-a160-96851b2ea410')
  union all
  -- quieta: a salida real solo se pasa a mano, con el botón
  select 4, 'cuenta ' || s.account_id || ' · en salida real (no cambia)', count(*)::text from public.conta_erp10_salida_empresa s where s.encendida group by s.account_id
  union all
  select 5, 'cuenta ' || k.account_id || ' · traídas de ERP10 · ' || k.tipo || ' (no cambia)', count(*)::text from public.conta_estimacion_erp10 k where k.traida_en < timestamptz '2026-12-22 08:00:00+01' group by k.account_id, k.tipo
  union all
  -- quieta: catálogo de serie, solo cambia con migraciones
  select 6, 'catálogo · tipos de retención de serie', count(*)::text from public.withholding_rate where is_system
  union all
  -- quieta: catálogo, solo cambia con migraciones
  select 7, 'catálogo · grupos de gastos', count(*)::text from public.conta_grupo_estimacion where tipo = 'gastos'
  union all
  select 8, 'funciones ' || p.proname, count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('conta_estimacion_traer_erp10', '_conta_alt8_corregir_recibida', 'conta_erp10_cuadre_reservar',
                       'conta_factura_desde_lectura', 'conta_recibida_guardar', 'conta_recibida_modificar_entera') group by p.proname
) t order by o, clave;
