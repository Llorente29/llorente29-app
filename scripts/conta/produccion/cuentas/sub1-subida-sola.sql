-- scripts/conta/produccion/cuentas/sub1-subida-sola.sql
--
-- SUB1 · la subida sola a Cegid de lo de los autónomos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
--   1 y 2. Facturas recibidas y documentos unidos a Cegid: los mismos. La tanda no mete, casa ni sube ninguna; eso lo hacen después las pasadas, una a una.
--   3. Autónomos con la subida encendida: los mismos (5). Los enciende conta_erp10_subida_repasar() cuando su Cegid está leído y casado.
--   4. Elegidos para empezar: 0 antes, 9 después.
--   5. Cuentas con la traída de los libros de Cegid encendida: 0 antes, 1 después.
select clave, valor from (
  -- quieta: corte fijo por el día en que entraron
  select 1 o, 'Recibidas en Sumied, de autónomos' clave, (select count(*) from public.supplier_invoice i join public.company_tax_profile p on p.company_id = i.company_id and p.tax_regime like 'directa%' where i.created_at < timestamptz '2026-12-24 14:00:00+00')::text valor
  union all
  -- quieta: corte fijo por el día en que se apuntaron
  select 2, 'Documentos unidos a Cegid al subirlos', (select count(*) from public.conta_erp10_vinculo v where v.modo = 'estimacion' and v.creado_en < timestamptz '2026-12-24 14:00:00+00')::text
  union all
  -- quieta: la tanda no enciende ninguna
  select 3, 'Con la subida de recibidas encendida', (select count(*) from public.conta_erp10_salida_empresa z where z.recibidas_solas)::text
  union all
  -- quieta: solo la pone la tanda; ningún proceso la escribe
  select 4, 'Elegidos para empezar', (select count(*) from public.conta_erp10_salida_empresa z where (to_jsonb(z) ->> 'subida_elegida')::boolean)::text
  union all
  -- quieta: el interruptor de la cuenta, uno por gestoría; solo lo cambia la tanda o un administrador a mano
  select 5, 'Cuentas con la traída encendida', (select count(*) from public.conta_erp10_traida_libros_cuenta c where c.modo = 'encendido')::text
) x order by o;
