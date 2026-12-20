-- scripts/conta/produccion/cuentas/claude-project-thread-shmywd.sql
--
-- ALT7e (0200) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambia dos funciones (conta_despacho_erp10_casar, conta_alta_bloque_revisar_cuadre). Ninguna tabla ni fila se mueve. Se cuentan, por cuenta
-- (regla 9) y con un corte fijo (20/12/2026 a las 01:00 de Madrid): las filas de la lista del despacho, las salidas a ERP10 encendidas y los
-- ítems del alta en bloque (no deben cambiar), y cuántas funciones hay con esos nombres (mismo número: nada de sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || d.account_id || ' · filas de la lista del despacho' clave, count(*)::text valor
    from public.conta_despacho_empresa d where d.creado_en < timestamptz '2026-12-20 01:00:00+01' group by d.account_id
  union all
  select 2, 'cuenta ' || s.account_id || ' · salidas a ERP10 (total · encendidas · en prueba)',
         count(*)::text || ' · ' || count(*) filter (where s.encendida)::text || ' · ' || count(*) filter (where s.en_prueba_item is not null)::text
    from public.conta_erp10_salida_empresa s where s.cambiado_en < timestamptz '2026-12-20 01:00:00+01' group by s.account_id
  union all
  select 3, 'todas las cuentas · ítems del alta en bloque', count(*)::text from public.conta_alta_bloque_item i where i.creado_en < timestamptz '2026-12-20 01:00:00+01'
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_despacho_erp10_casar', 'conta_alta_bloque_revisar_cuadre') group by p.proname
) t order by o, clave;
