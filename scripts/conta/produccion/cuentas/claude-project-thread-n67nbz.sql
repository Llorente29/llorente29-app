-- scripts/conta/produccion/cuentas/claude-project-thread-n67nbz.sql
--
-- IAN3 e IAN4 · Qué clientes deben (0730) y los agentes (0800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Solo añaden funciones y dos tablas nuevas, y encienden los agentes en el único despacho con la conexión con la IA (se cuenta): no se mueve nada que exista. Se miden, con un corte fijo (22/12/2026 a las 07:00 de
-- Madrid) y por cuenta (regla 9), los clientes, las facturas y la deuda anterior apuntada, y los totales de toda la base.
select clave, valor from (
  select 1 o, 'cuenta ' || p.account_id || ' · clientes (party)' clave, count(*)::text valor
    from public.party p where p.created_at < timestamptz '2026-12-22 07:00:00+01' group by p.account_id
  union all
  select 2, 'cuenta ' || i.account_id || ' · facturas', count(*)::text
    from public.customer_invoice i where i.created_at < timestamptz '2026-12-22 07:00:00+01' group by i.account_id
  union all
  select 3, 'cuenta ' || d.account_id || ' · deuda anterior apuntada', count(*)::text
    from public.conta_deuda_anterior d where d.creado_at < timestamptz '2026-12-22 07:00:00+01' group by d.account_id
  union all
  select 4, 'todas las cuentas · clientes (party)', count(*)::text from public.party where created_at < timestamptz '2026-12-22 07:00:00+01'
  union all
  select 5, 'todas las cuentas · facturas', count(*)::text from public.customer_invoice where created_at < timestamptz '2026-12-22 07:00:00+01'
  union all
  select 6, 'despachos con la conexión con la IA encendida', count(*)::text from public.conta_conector_ajuste where activo -- quieta: una fila por despacho, que solo cambia si alguien enciende o apaga la conexión a mano en Configuración
) x order by o, clave;
