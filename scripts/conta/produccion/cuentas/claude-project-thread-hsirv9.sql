-- scripts/conta/produccion/cuentas/claude-project-thread-hsirv9.sql
--
-- CAV (0030) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0030 solo añade (una tabla nueva y tres funciones): no debe mover ni un asiento (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · journal_entry' as clave, count(e.id)::text as valor
  from public.accounts c
  left join public.journal_entry e on e.account_id = c.id and e.created_at < timestamptz '2026-12-21 00:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · journal_entry anulados', count(e.id)::text
  from public.accounts c
  left join public.journal_entry e on e.account_id = c.id and e.status = 'anulado' and e.created_at < timestamptz '2026-12-21 00:00:00+01'
 group by c.id
 order by 1;
