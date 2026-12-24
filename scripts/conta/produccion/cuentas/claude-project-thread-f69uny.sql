-- scripts/conta/produccion/cuentas/claude-project-thread-f69uny.sql
--
-- CAR1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. Con corte fijo.
select clave, valor from (
  select 1 o, 'total · responsables de clientes por estado' clave, coalesce(string_agg(estado || ' ' || n, ', ' order by estado), '') valor
    from (select estado, count(*) n from public.conta_crm_cliente_responsable where creado_at < timestamptz '2026-12-23 00:00:00+01' group by estado) x
  union all
  select 2, 'total · personas del equipo (y de baja)', count(*)::text || ' y ' || count(*) filter (where baja_at is not null)::text
    from public.conta_crm_persona where creado_at < timestamptz '2026-12-23 00:00:00+01'
) t order by o, clave;
