-- scripts/conta/produccion/cuentas/claude-project-thread-7f2cvj.sql
--
-- LOT1 · La tabla de lo mandado a leer por lotes. SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
-- quieta: mira el catálogo, que solo cambia con la tanda.
select clave, valor from (values
  (1, 'tabla de lotes', (select count(*) from pg_class where oid = to_regclass('public.conta_drive_lote'))),
  (2, 'con seguridad por filas', (select count(*) from pg_class where oid = to_regclass('public.conta_drive_lote') and relrowsecurity)),
  (3, 'función de tomar lotes', (select count(*) from pg_proc where oid = to_regprocedure('public._conta_drive_lotes_tomar(integer,integer)')))) v(o, clave, valor) order by o;
