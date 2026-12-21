-- scripts/conta/produccion/cuentas/claude-project-thread-hqfmuo.sql
--
-- Subcuentas bajo una cuenta con hijas (1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1500 cambia dos funciones (conta_diez_subcuentas y company_account_madre): no mueve ninguna fila. Por cuenta (regla 9).
select 'cuenta ' || c.id || ' · company_account' as clave, count(a.id)::text as valor
  from public.accounts c
  left join public.company_account a on a.account_id = c.id and a.created_at < timestamptz '2026-12-21 15:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · journal_entry', count(j.id)::text
  from public.accounts c
  left join public.journal_entry j on j.account_id = c.id and j.created_at < timestamptz '2026-12-21 15:00:00+01'
 group by c.id
 order by 1;
