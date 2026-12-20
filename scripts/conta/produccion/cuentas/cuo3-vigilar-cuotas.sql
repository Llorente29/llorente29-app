-- scripts/conta/produccion/cuentas/cuo3-vigilar-cuotas.sql
--
-- CUO3 (0230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0230 añade una columna (cuotas_hasta) a la configuración de CB5, una tabla de fotos (vacía), tres funciones y un cron. Solo fija
-- cuotas_hasta = 11/01/2027 en la fila de Anny. Ninguna fila de cobro ni de facturas se mueve; no manda nada a clientes.
select clave, valor from (
  select 1 o, 'conta_cuota_vigilancia_foto · filas (0 antes y después de aplicar; se llena de noche)' clave, case when to_regclass('public.conta_cuota_vigilancia_foto') is null then '0' else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_cuota_vigilancia_foto', false, true, '')))[1]::text end valor
  union all
  select 2, 'conta_cobro_vigilancia_config · filas (las mismas antes y después)', (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_cobro_vigilancia_config', false, true, '')))[1]::text
  union all
  select 3, 'funciones de CUO3 (0 antes, 3 después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_cuotas_vigilar_guardar', 'conta_cuotas_vigilar_despertar', 'conta_pantalla_clientes_servicio')
  union all
  select 4, 'conta_pantalla_clientes · sobrecargas (1 antes y después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_pantalla_clientes'
) t order by o, clave;
