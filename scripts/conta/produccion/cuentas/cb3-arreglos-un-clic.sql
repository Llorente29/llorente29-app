-- scripts/conta/produccion/cuentas/cb3-arreglos-un-clic.sql
--
-- CB3 (1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1500 añade conta_cobro_paga_por (vacía) y seis funciones, y cambia la comprobación interna de CB1. Ninguna fila se mueve al aplicarla.
select clave, valor from (
  select 1 o, 'conta_cobro_paga_por · tabla (1 = existe)' clave, count(*)::text valor from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relname = 'conta_cobro_paga_por'   -- 0 antes, 1 después
  union all
  select 2, 'funciones de arreglo de CB3', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_cobro_pasar_al_pagador', 'conta_cobro_facturar_aqui', 'conta_cobro_aceptar_pagador', 'conta_cobro_usar_correo_gc', 'conta_cobro_tipo_cliente')   -- 0 antes, 5 después
  union all
  select 3, 'comprobación de CB1 · lleva la acción (1 = sí)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = '_conta_cobro_comprobar_filas' and pg_get_functiondef(p.oid) like '%paga_por_decidido%'   -- 0 antes, 1 después
  union all
  select 4, 'cuotas vivas (conta_linea sin baja ni hasta pasado)', count(*)::text from public.conta_linea where hasta is null or hasta >= current_date   -- igual antes y después
) t order by o, clave;
