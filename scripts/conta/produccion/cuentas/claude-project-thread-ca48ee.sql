-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee.sql
--
-- ALTA EN BLOQUE DE ERP10 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Aplicarla no crea ni quita ningún lote ni ítem; sus estados no
-- se cuentan, porque la subida los mueve mientras trabaja.
select clave, valor from (
  select 1 o, 'todas las cuentas · ítems del alta en bloque' clave, count(*)::text valor from public.conta_alta_bloque_item i where i.creado_en < timestamptz '2026-12-22 23:00:00+01'
  union all
  select 2, 'todas las cuentas · lotes del alta en bloque', count(*)::text from public.conta_alta_bloque b where b.creado_en < timestamptz '2026-12-22 23:00:00+01'
  union all
  select 3, 'funciones ' || p.proname, count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('conta_alta_bloque_reservar', 'conta_alta_bloque_despertar', 'conta_alta_bloque_crear') group by p.proname
  union all
  select 4, 'todas las cuentas · recibidas con código de la cuenta que más tiene', coalesce(max(n), 0)::text
    from (select count(*) n from public.supplier_invoice s where s.code ~ '^FAC-' and s.created_at < timestamptz '2026-12-23 05:30:00+01' group by s.account_id) x
) t order by o, clave;
