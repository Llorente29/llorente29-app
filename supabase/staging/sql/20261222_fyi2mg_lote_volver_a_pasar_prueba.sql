-- supabase/staging/sql/20261222_fyi2mg_lote_volver_a_pasar_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T0910 (los fallidos del lote, otra vez a la cola): ROLLBACK, en la asesoría de la semilla P01. Los dos
-- lotes con su identificador y empresas INVENTADAS (T11): la migración pasada dos veces y su vuelta atrás.
--   a. pasan al lote abierto los cuatro a medias y los cuatro sin cuadrar, con su paso por hacer; 160 y 680 se quedan, a la espera de cuadre;
--      los cinco rechazados vuelven a pendiente; los demás no cambian; el número de ítems de cada lote es el que tiene;
--   b. otra vez: nada;
--   c. la vuelta atrás los deja como estaban;
--   d. sin lote abierto, se reabre el viejo y van los trece a él.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LOTE22: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
do $$
declare a constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v constant uuid := '1d35c380-232b-4cb1-9a5a-f575b3d93ee6'; n constant uuid := 'b28aa1d5-ad1f-482f-a160-96851b2ea410'; c text; e uuid; k int := 0;
begin
  update public.conta_alta_bloque set estado = 'anulado' where account_id = a and estado in ('esperando', 'en_marcha', 'frenado');
  insert into public.conta_alta_bloque (id, account_id, ok_por, ok_por_nombre, ok_en, ok_texto, estado, n_items, acabado_en)
  values (v, a, 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', now(), 'prueba', 'acabado', 11, now()), (n, a, 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', now(), 'prueba', 'en_marcha', 7, null);
  foreach c in array array['713', '735', '847', '17', '196', '392', '388', '530', '160', '680', '921'] loop
    k := k + 1; e := gen_random_uuid();
    insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (e, a, 'PRUEBA LOTE22 ' || c, 'X' || lpad(c, 7, '0') || 'T', 'nif_es', 'self_employed', true);
    insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, tramo, movimientos, estado, company_id, causa, causa_texto, cuenta_freno, pasos, noche_cuadre, cuadre_estado, cuadre_diferencias)
    select v, a, c, k, 'simplificada', now(), 1, 10, case when k <= 4 then 'fallo' else 'en_prueba' end, e,
           case when k <= 4 then 'traer_recibidas_23505' when k <= 10 then 'cuadre_casillas' end, 'x', k > 4,
           jsonb_build_object('alta', '{"ok":true,"n":1}'::jsonb, 'bienes', '{"ok":true,"n":0}'::jsonb, 'ingresos', '{"ok":true,"n":5}'::jsonb,
                              'recibidas', case when k <= 4 then '{"ok":false,"n":0,"sqlstate":"23505"}'::jsonb else '{"ok":true,"n":9}'::jsonb end),
           case when k > 4 then date '2026-12-22' end, case when k between 5 and 10 then 'no_cuadra' end, case when k between 5 and 10 then 9 end;
  end loop;
  k := 0;
  foreach c in array array['1018', '1076', '1180', '1227', '1265', '1300', '1301'] loop
    k := k + 1;
    insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, tramo, movimientos, estado, causa, causa_texto, cuenta_freno)
    values (n, a, c, k, 'simplificada', now(), 0, 0, case when k <= 5 then 'fallo' when k = 6 then 'pendiente' else 'saltado' end,
            case when k = 3 then 'erp10_no_existe' when k <= 5 then 'erp10_claves' when k = 7 then 'territorio' end, 'x', false);
  end loop;
end $$;
create temporary table antes as select codigo, lote_id, estado, causa, pasos, cuadre_estado from public.conta_alta_bloque_item where lote_id in ('1d35c380-232b-4cb1-9a5a-f575b3d93ee6', 'b28aa1d5-ad1f-482f-a160-96851b2ea410');

\i supabase/migrations/20261222T0910_fyi2mg_lote_volver_a_pasar.sql
\i supabase/migrations/20261222T0910_fyi2mg_lote_volver_a_pasar.sql

do $$
declare v constant uuid := '1d35c380-232b-4cb1-9a5a-f575b3d93ee6'; n constant uuid := 'b28aa1d5-ad1f-482f-a160-96851b2ea410'; x text;
begin
  select string_agg(codigo, ',' order by codigo::int) into x from public.conta_alta_bloque_item where lote_id = n and estado = 'pendiente';
  if x is distinct from '17,196,388,392,530,713,735,847,1018,1076,1180,1227,1265,1300' then raise exception 'PRUEBA LOTE22 · a: pendientes del lote abierto: %', x; end if;
  select string_agg(codigo, ',' order by codigo::int) into x from public.conta_alta_bloque_item where lote_id = v;
  if x is distinct from '160,680,921' then raise exception 'PRUEBA LOTE22 · a: en el lote viejo quedan %', x; end if;
  if exists (select 1 from public.conta_alta_bloque_item where lote_id = v and codigo in ('160', '680') and (estado <> 'en_prueba' or cuadre_estado is not null or noche_cuadre <= date '2026-12-22' or noche_cuadre < (now() at time zone 'Europe/Madrid')::date)) then raise exception 'PRUEBA LOTE22 · a: 160 y 680 no esperan el cuadre.'; end if;
  if exists (select 1 from public.conta_alta_bloque_item where lote_id = n and codigo in ('392', '388', '530', '713', '735', '847', '17') and (pasos #>> '{recibidas,ok}' <> 'false' or pasos #>> '{ingresos,ok}' <> 'true' or pasos #>> '{alta,ok}' <> 'true')) then raise exception 'PRUEBA LOTE22 · a: los pasos por hacer no son las recibidas.'; end if;
  if (select pasos #>> '{ingresos,ok}' || (pasos #>> '{recibidas,ok}') from public.conta_alta_bloque_item where lote_id = n and codigo = '196') <> 'falsetrue' then raise exception 'PRUEBA LOTE22 · a: el 196 repite sus emitidas.'; end if;
  if exists (select 1 from public.conta_alta_bloque b where b.id in (v, n) and b.n_items <> (select count(*) from public.conta_alta_bloque_item i where i.lote_id = b.id)) then raise exception 'PRUEBA LOTE22 · a: el número de ítems no es el que hay.'; end if;
  raise notice 'LOTE22 · volver a pasar · a y b ✓';
end $$;

\i supabase/vuelta-atras/20261222T0910_fyi2mg_lote_volver_a_pasar.down.sql
do $$
declare x text;
begin
  select string_agg(a.codigo, ',') into x from antes a left join public.conta_alta_bloque_item i on i.codigo = a.codigo and i.lote_id = a.lote_id
   where i.id is null or (i.estado, coalesce(i.causa, ''), i.pasos, coalesce(i.cuadre_estado, '')) is distinct from (a.estado, coalesce(case when a.codigo = '530' then 'cuadre_recibida' else a.causa end, ''), a.pasos, coalesce(a.cuadre_estado, ''));
  if x is not null then raise exception 'PRUEBA LOTE22 · c: la vuelta atrás no deja como estaban: %', x; end if;
  -- d · sin lote abierto
  update public.conta_alta_bloque set estado = 'acabado' where id = 'b28aa1d5-ad1f-482f-a160-96851b2ea410';
end $$;
\i supabase/migrations/20261222T0910_fyi2mg_lote_volver_a_pasar.sql
do $$ begin
  if (select estado from public.conta_alta_bloque where id = '1d35c380-232b-4cb1-9a5a-f575b3d93ee6') <> 'esperando'
     or (select count(*) from public.conta_alta_bloque_item where lote_id = '1d35c380-232b-4cb1-9a5a-f575b3d93ee6' and estado = 'pendiente') <> 13
     or exists (select 1 from public.conta_alta_bloque b where b.id in ('1d35c380-232b-4cb1-9a5a-f575b3d93ee6', 'b28aa1d5-ad1f-482f-a160-96851b2ea410') and b.n_items <> (select count(*) from public.conta_alta_bloque_item i where i.lote_id = b.id)) then
    raise exception 'PRUEBA LOTE22 · d: no se ha reabierto el lote viejo con los 13.'; end if;
  raise notice 'PRUEBA LOTE22 (volver a pasar): en verde.';
end $$;
rollback;
