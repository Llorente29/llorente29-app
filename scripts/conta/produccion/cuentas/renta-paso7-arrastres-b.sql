-- scripts/conta/produccion/cuentas/renta-paso7-arrastres-b.sql
--
-- Renta paso 7 PR B (1200) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1200 cambia la clave de conta_renta_arrastre y añade columnas: no debe mover ni una fila (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · conta_renta_arrastre' as clave, count(a.id)::text as valor
  from public.accounts c
  left join public.conta_renta_arrastre a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-17 00:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · conta_renta_calculo', count(k.id)::text
  from public.accounts c
  left join public.conta_renta_calculo k on k.account_id = c.id and k.calculado_at < timestamptz '2026-12-17 00:00:00+01'
 group by c.id
 order by 1;
