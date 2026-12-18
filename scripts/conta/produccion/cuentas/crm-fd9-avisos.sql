-- scripts/conta/produccion/cuentas/crm-fd9-avisos.sql
--
-- FD9 · Avisos de la ficha · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: hoy = 18/12/2026 (Europe/Madrid), clientes dados de alta antes del 18/12/2026 00:00 de Madrid y descartes
-- anteriores a las 23:59 de ese día.
-- Por cuenta (regla 9): clientes activos o morosos (conta_gestoria_cliente) y, por aviso, cuántos de ellos lo tienen y qué
-- porcentaje son (umbral de la coordinadora: más del 20 % → se publica APAGADO). Antes de la 1645 las funciones no
-- existen: las filas de avisos y descartes salen «sin la 1645».
select clave, valor from (
  select 1 o, 'cuenta ' || g.account_id || ' · clientes activos o morosos' clave, count(*)::text valor
    from public.conta_gestoria_cliente g where g.situacion in ('activo', 'moroso') and g.created_at < timestamptz '2026-12-18 00:00:00+01' group by g.account_id
  union all
  select 2, 'avisos', case when to_regprocedure('public._conta_crm_ficha_avisos_calc(uuid,uuid,date)') is null then 'sin la 1645' else 'calculados abajo' end
  union all
  select 3, 'cuenta ' || (x->>'cuenta') || ' · aviso ' || (x->>'aviso'), (x->>'clientes') || ' clientes · ' || (x->>'pct') || ' %'
    from jsonb_array_elements(case when to_regprocedure('public._conta_crm_ficha_avisos_calc(uuid,uuid,date)') is null then '[]'::jsonb
      else (xpath('/row/j/text()', query_to_xml($q$
        with c as (select g.account_id, g.party_id from public.conta_gestoria_cliente g where g.situacion in ('activo', 'moroso') and g.created_at < timestamptz '2026-12-18 00:00:00+01'),
             t as (select account_id, count(*) n from c group by account_id),
             a as (select c.account_id, x.aviso_id, count(distinct c.party_id) n
                     from c cross join lateral public._conta_crm_ficha_avisos_calc(c.account_id, c.party_id, date '2026-12-18') x
                    group by c.account_id, x.aviso_id)
        select coalesce(jsonb_agg(jsonb_build_object('cuenta', a.account_id, 'aviso', a.aviso_id, 'clientes', a.n,
                 'pct', round(100.0 * a.n / t.n, 1)) order by a.account_id, a.aviso_id), '[]'::jsonb)::text as j
          from a join t using (account_id)$q$, false, true, '')))[1]::text::jsonb end) x
  union all
  select 4, 'descartes (todas las cuentas, hasta el corte)',
         case when to_regprocedure('public.conta_crm_ficha_avisos(uuid,uuid)') is null then 'sin la 1645'
              else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_crm_ficha_aviso_descarte
                     where at < timestamptz ''2026-12-18 23:59:00+01''', false, true, '')))[1]::text end
) x order by o, clave;
