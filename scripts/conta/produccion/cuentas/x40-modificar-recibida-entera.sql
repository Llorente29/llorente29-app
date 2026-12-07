-- scripts/conta/produccion/cuentas/x40-modificar-recibida-entera.sql
--
-- X40 · «Modificar» una recibida contabilizada entera (1200 y 1201) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Ni la 1200 ni la 1201 cambian un asiento o una factura al aplicarse (añaden una función y cuatro columnas, y cambian
-- «¿se puede?», que solo lee). Se mide que el diario y el libro de IVA no se mueven: por cuenta (regla 9), cuántos
-- asientos validados de recibidas y cuántas filas del libro de IVA; cuántas modificaciones hay ya (las del X26); y
-- cuántas empresas tienen la cadena de huellas rota (la que «Modificar» vuelve a encadenar).
-- Corte fijo: lo creado antes del 07/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || e.account_id || ' · asientos validados de recibidas' clave, count(*)::text valor
    from public.journal_entry e
   where e.status = 'validado' and e.source_type = 'supplier_invoice' and e.created_at < timestamptz '2026-12-07 00:00:00+01'
   group by e.account_id
  union all
  select 2, 'cuenta ' || v.account_id || ' · filas del libro de IVA', count(*)::text
    from public.vat_book_entry v where v.created_at < timestamptz '2026-12-07 00:00:00+01' group by v.account_id
  union all
  select 3, 'cuenta ' || m.account_id || ' · recibidas modificadas (X26)', count(*)::text
    from public.conta_recibida_modificada m where m.at < timestamptz '2026-12-07 00:00:00+01' group by m.account_id
  union all
  select 4, 'todas las cuentas · empresas con la cadena de huellas rota', count(*)::text
    from public.company c where c.created_at < timestamptz '2026-12-07 00:00:00+01' and public._conta_cadena_rota(c.id) <> 0
) t order by o, clave;
