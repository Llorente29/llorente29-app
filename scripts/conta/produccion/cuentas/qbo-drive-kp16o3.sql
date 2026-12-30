-- scripts/conta/produccion/cuentas/qbo-drive-kp16o3.sql
--
-- QBO · repaso de su carpeta de Drive (20261230T0940) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1. Ficheros que dicen en qué asiento está su gasto: de 2 a 23.
--   2. Ficheros sin leer, de los 13 medidos: de 13 a 3.
--   3. Las cuatro facturas por revisar que ya estaban en los libros: de 4 a 0.
--   4. El banco de QBO a 24/12 (82.362,10): no se mueve.
select clave, valor from (
  -- quieta: ese texto solo lo pone una persona o esta tanda
  select 1 o, 'ficheros que dicen en qué asiento está su gasto' clave, (select count(*) from public.conta_drive_fichero f where f.carpeta_id = '297659b5-0d7f-40a5-b98c-08376c4d9cb2' and f.texto like 'Su gasto ya está en los libros%')::text valor
  union all
  -- quieta: los de antes de la tanda; uno nuevo en la carpeta no cuenta
  select 2, 'ficheros sin leer, de los vistos hasta el 30/12', (select count(*) from public.conta_drive_fichero f where f.carpeta_id = '297659b5-0d7f-40a5-b98c-08376c4d9cb2' and f.estado in ('no_se_lee', 'error') and f.creado_en_drive < timestamptz '2026-12-30 00:00+00')::text
  union all
  -- quieta: esas cuatro facturas solo cambian con esta tanda
  select 3, 'las cuatro facturas por revisar que ya estaban en los libros', (select count(*) from public.supplier_invoice s where s.status = 'en_revision'
    and s.id in ('c314e91e-53e0-4e2b-b67d-eb9fcbfe2346', '136de289-589e-4c3a-b2a5-357e1254aebc', '73bddbcd-5b04-4ae2-9395-d1914636c7e7', '6f46b4ee-a393-456b-95fb-6e0280bea49c'))::text
  union all
  -- quieta: esta tanda no toca ningún asiento
  select 4, 'banco de QBO a 24/12, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-12-24')::text
) z order by o, clave;
