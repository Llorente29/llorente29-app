-- scripts/conta/produccion/cuentas/sub1-subida-para-todos.sql
--
-- SUB1 · la subida sola a Cegid, para todos los autónomos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
--   1. Documentos unidos a Cegid al subirlos: los mismos. La tanda no sube ninguno.
--   2. Cuentas con la subida para todos: 0 antes, 1 después.
--   3. Cuentas con la traída de los libros de Cegid encendida: 1 y 1.
select clave, valor from (
  -- quieta: corte fijo por el día en que se apuntaron
  select 1 o, 'Documentos unidos a Cegid al subirlos' clave, (select count(*) from public.conta_erp10_vinculo v where v.modo = 'estimacion' and v.creado_en < timestamptz '2026-12-25 06:00:00+00')::text valor
  union all
  -- quieta: el interruptor de la cuenta, uno por gestoría; solo lo cambia la tanda
  select 2, 'Cuentas con la subida para todos', (select count(*) from public.conta_erp10_traida_libros_cuenta c where c.subida = 'todos')::text
  union all
  -- quieta: el interruptor de la cuenta, uno por gestoría; solo lo cambia una tanda o un administrador a mano
  select 3, 'Cuentas con la traída encendida', (select count(*) from public.conta_erp10_traida_libros_cuenta c where c.modo = 'encendido')::text
) x order by o;
