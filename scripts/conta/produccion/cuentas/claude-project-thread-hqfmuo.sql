-- scripts/conta/produccion/cuentas/claude-project-thread-hqfmuo.sql
--
-- Importar descuadre de ERP10 (0700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0700 cambia conta_diez_importar: no mueve ninguna fila. Por cuenta (regla 9).
select 'cuenta ' || c.id || ' · company_account' as clave, count(a.id)::text as valor
  from public.accounts c
  left join public.company_account a on a.account_id = c.id and a.created_at < timestamptz '2026-12-22 07:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · journal_entry', count(j.id)::text
  from public.accounts c
  left join public.journal_entry j on j.account_id = c.id and j.created_at < timestamptz '2026-12-22 07:00:00+01'
 group by c.id
 order by 1;
