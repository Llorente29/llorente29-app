-- scripts/conta/produccion/cuentas/cuo2-aprobar-cuotas.sql
--
-- CUO2 (0010) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0010 añade tres tablas, dos disparadores BEFORE (conta_linea, conta_tarifa) y las funciones de aprobar, y cambia conta_notas_emitir y
-- conta_cobro_candado (misma firma). Ninguna fila se mueve al aplicarla: las tres tablas nuevas quedan vacías y sin aprobadores el candado no rige.
select clave, valor from (
  select 1 o, 'conta_cobro_aprobador · filas (0 antes y después; la primera persona la pone un administrador desde la pantalla)' clave, case when to_regclass('public.conta_cobro_aprobador') is null then 'no existe' else (select count(*)::text from public.conta_cobro_aprobador) end valor
  union all
  select 2, 'conta_cuota_aprobacion · filas (0 antes y después)', case when to_regclass('public.conta_cuota_aprobacion') is null then 'no existe' else (select count(*)::text from public.conta_cuota_aprobacion) end
  union all
  select 3, 'conta_cuota_cambio_tras_aprobar · filas (0 antes y después)', case when to_regclass('public.conta_cuota_cambio_tras_aprobar') is null then 'no existe' else (select count(*)::text from public.conta_cuota_cambio_tras_aprobar) end
  union all
  select 4, 'disparadores del candado en conta_linea y conta_tarifa (0 antes, 2 después)', count(*)::text from pg_trigger t
   where not t.tgisinternal and t.tgname in ('conta_linea_candado', 'conta_tarifa_candado')
  union all
  select 5, 'conta_notas_emitir · lleva el freno de CUO2 (0 antes, 1 después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_notas_emitir' and pg_get_functiondef(p.oid) like '%_conta_cuota_frenan%'
  union all
  select 6, 'conta_cobro_candado · lleva el freno de CUO2 (0 antes, 1 después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_cobro_candado' and pg_get_functiondef(p.oid) like '%_conta_cuota_frenan%'
  union all
  select 7, 'conta_notas_emitir · sobrecargas (1 antes y después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_notas_emitir'
  union all
  select 8, 'conta_cuota_aprobar · funciones (0 antes, 1 después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_cuota_aprobar'
) t order by o, clave;
