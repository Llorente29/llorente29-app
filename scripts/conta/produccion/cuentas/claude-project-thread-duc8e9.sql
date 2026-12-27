-- scripts/conta/produccion/cuentas/claude-project-thread-duc8e9.sql
--
-- PED1 · Las peticiones de factura guardadas que nunca han salido, antes y después. SOLO LEE. Solo recuentos (T11). La tanda no toca filas: tiene que dar
-- lo mismo antes y después. Con corte de fecha: lo que se guarde durante el ensayo no cuenta.
select clave, valor from (
  select 1 o, 'peticiones de factura' clave, count(*)::text valor from public.conta_banco_peticion where creada_en < timestamptz '2026-12-27 00:00+00'
  union all select 2, 'por estado', coalesce(string_agg(estado || ' ' || n, ', ' order by estado), 'ninguna')
    from (select estado, count(*) n from public.conta_banco_peticion where creada_en < timestamptz '2026-12-27 00:00+00' group by estado) e
  union all select 3, 'despachos y empresas con alguna', count(distinct account_id) || ' · ' || count(distinct company_id) from public.conta_banco_peticion where creada_en < timestamptz '2026-12-27 00:00+00'
  union all select 4, 'cargos marcados como pedidos', count(*)::text from public.conta_banco_revision where estado = 'pedida' and cuando < timestamptz '2026-12-27 00:00+00'
  union all select 5, 'cargos que están en más de una petición', count(*)::text from (
    select m from public.conta_banco_peticion p cross join unnest(p.movimientos) m where p.estado = 'preparada' and p.creada_en < timestamptz '2026-12-27 00:00+00' group by m having count(*) > 1) d
) t order by o;
