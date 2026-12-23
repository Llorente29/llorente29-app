-- supabase/staging/sql/20261223_wdpn13_cn5g_devuelto_sin_factura_prueba.sql
--
-- SOLO STAGING (y una base local, con la CN5b). Prueba de la 20261223T1930 (CN5g · un cobro devuelto por GoCardless y sin factura no es un hueco), con \i dentro de
-- la transacción y ROLLBACK: staging no cambia. En la empresa del extracto del núcleo (semilla K02), todo inventado (T11).
--   1. Devuelto y sin factura: sale aparte, con su porqué, y no falta. Devuelto con factura, o cobrado y sin devolver: falta, como antes.
--   2. La función es solo del servicio, y la vuelta atrás la deja como estaba.
-- sin usuario: la función es solo del servicio, y el punto 2 comprueba que authenticated no la puede ejecutar.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN5g: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table cn5g_antes as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261223T1930_wdpn13_cn5g_devuelto_sin_factura' and r.firma like '%conta_erp10_cuadre_sociedad_cobros%'),
                  md5(pg_get_functiondef('public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date)'::regprocedure))) as huella;
\i supabase/migrations/20261223T1930_wdpn13_cn5g_devuelto_sin_factura.sql
\i supabase/migrations/20261223T1930_wdpn13_cn5g_devuelto_sin_factura.sql

-- Una base local puede no tener todavía la columna de los cobros al día (la pone su propia tanda).
alter table public.conta_erp10_salida_empresa add column if not exists cobros_al_dia boolean not null default false;
-- Solo se inventan filas: sin claves ajenas ni disparadores.
set local session_replication_role = replica;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; bco constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  d1 constant date := (now() at time zone 'Europe/Madrid')::date - 10; m text;
begin
  if d1 < date '2026-11-01' then raise exception 'PRUEBA CN5g · 0: la función mira desde el 01/11/2026.'; end if;
  delete from public.conta_gc_cobro where company_id = bco;
  delete from public.conta_gc_asiento where company_id = bco;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre) values (bco, a, false, '99903', 8, '2026-11-01', 'prueba CN5g') on conflict (company_id) do nothing;
  update public.conta_erp10_salida_empresa set cobros_al_dia = true where company_id = bco;
  -- 1 devuelto y sin factura · 2 devuelto y con factura · 3 cobrado y sin factura
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, importe, fecha) values
    (bco, 'PM-CN5G-1', a, 'charged_back', 10, d1), (bco, 'PM-CN5G-2', a, 'charged_back', 20, d1), (bco, 'PM-CN5G-3', a, 'paid_out', 30, d1);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (bco, a, 'PM-CN5G-2', gen_random_uuid());
  select string_agg(format('%s=%s=%s=%s', e ->> 'clave', e ->> 'importe', e ->> 'falta', e ->> 'motivo'), ' | ' order by e ->> 'clave') into m
    from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_cobros(bco, d1, d1)) e where e ->> 'clave' like 'gc:cobro:PM-CN5G-%';
  if m is distinct from 'gc:cobro:PM-CN5G-1=1000=false=GoCardless lo devolvió y no paga ninguna factura: entró y volvió a salir.'
      || ' | gc:cobro:PM-CN5G-2=2000=true=Tiene todo lo que hace falta y no tiene su asiento. | gc:cobro:PM-CN5G-3=3000=true=Tiene todo lo que hace falta y no tiene su asiento.' then
    raise exception 'PRUEBA CN5g · 1: %', m; end if;
  raise notice 'PRUEBA CN5g · 1 OK';
  if has_function_privilege('anon', 'public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date)', 'execute') or has_function_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date)', 'execute') then raise exception 'PRUEBA CN5g · 2: solo del servicio.'; end if;
end $$;
set local session_replication_role = origin;

\i supabase/vuelta-atras/20261223T1930_wdpn13_cn5g_devuelto_sin_factura.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date)'::regprocedure)) is distinct from (select huella from cn5g_antes) then
    raise exception 'PRUEBA CN5g · 2: la vuelta atrás tiene que dejar la función como estaba.';
  end if;
  raise notice 'PRUEBA CN5g: comprobaciones en verde';
end $$;
rollback;
