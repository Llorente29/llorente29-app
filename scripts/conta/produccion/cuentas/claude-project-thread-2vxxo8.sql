-- scripts/conta/produccion/cuentas/claude-project-thread-2vxxo8.sql
--
-- COM1 · Las compras de ERP10 leídas por el alta y no metidas en Sumied. SOLO LEE. Solo recuentos (T11), siempre las mismas filas. Con corte de
-- fecha (lo medido y lo creado antes del 24/12/2026 a las 7:00 de Madrid), para que lo que entra solo cada día no pare el ensayo.
with leidas as materialized (
  select t.company_id, t.gasto is not null con_gasto,
         exists (select 1 from public.conta_estimacion_erp10 e where e.company_id = t.company_id and e.tipo = 'recibida' and e.ejercicio = t.ejercicio
                                                                 and e.actividad = t.actividad and e.numero = t.numero) dentro
    from public.conta_estimacion_erp10_tipo t where t.medido_en < timestamptz '2026-12-24 06:00:00+00')
select clave, valor from (
  select 1 o, 'compras leídas en ERP10 cuyo gasto no es la base' clave, count(*) filter (where con_gasto)::text valor from leidas
  union all select 2, 'de esas, sin entrar en Sumied', count(*) filter (where con_gasto and not dentro)::text from leidas
  union all select 3, 'empresas con alguna sin entrar', count(distinct company_id) filter (where con_gasto and not dentro)::text from leidas
) t order by o;
