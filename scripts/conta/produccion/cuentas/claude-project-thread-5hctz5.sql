-- scripts/conta/produccion/cuentas/claude-project-thread-5hctz5.sql
--
-- 5hctz5 (1100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1100 añade una función y cambia en caliente conta_cruce_otra_empresa (misma firma). No toca filas. Se mide que lo
-- cobrado por otra vía (a mano y del cruce) y los cobros del banco casados no se mueven durante el ensayo (por cuenta,
-- regla 9, con corte fijo: lo apuntado antes del 17/12/2026 a las 00:00 de Madrid).
select 'cuenta ' || c.id || ' · cobrado por otra vía (con y sin movimiento)' as clave,
       count(o.gc_id)::text || ' · ' || count(o.movement_id)::text as valor
  from public.accounts c
  left join public.conta_gc_cobro_otra_via o on o.account_id = c.id and o.cuando < timestamptz '2026-12-17 00:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · cobros del banco casados hasta el 16/12', count(b.movement_id)::text
  from public.accounts c
  left join public.conta_banco_cobro b on b.account_id = c.id and b.estado = 'casado' and b.fecha <= date '2026-12-16'
 group by c.id
 order by 1;
