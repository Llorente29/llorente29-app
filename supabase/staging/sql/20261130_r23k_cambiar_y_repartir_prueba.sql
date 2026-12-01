-- supabase/staging/sql/20261130_r23k_cambiar_y_repartir_prueba.sql
--
-- SOLO STAGING. Prueba del R23k (20261130T2010_r23k_cambiar_y_repartir), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK. En la primera empresa de la cuenta A, con todo INVENTADO, en el mes
-- 2031-11. La relación del mes, como el administrador a1. Lo de Cegid lo hace conta-cegid-mandar (cambiar.ts, con su
-- prueba unitaria): aquí, lo que escribe la base.
--   1. Antes: tres cobros de GoCardless (145,20 del 931; 24,20 del 933; 60,50 del 935, ya retirado de Cegid): cuadra.
--   2. Repartir 145,20 en 72,60 (se queda en el 931) + 72,60 (al 932): la línea nueva «:reparto», «mandando» y sin número;
--      la relación sigue cuadrando al céntimo, con el mismo cobrado, y las facturas por emitir son la del 931 y la del 932.
--   3. Otra vez: para (ya repartido). Partes que no suman, o sin IVA al céntimo: para. Con una corrección viva: para.
--   4. Una línea ya retirada de Cegid: la parte nueva también va retirada y el mes cuenta una retirada más.
--   5. Cambiar el cliente (lo que hace la base al acabar): la corrección de la línea se va con ella, la revisión de las dos
--      facturas y el visto bueno dejan de valer (no se borran), y queda apuntado. La relación, igual.
--   6. La vuelta atrás: con cambios apuntados, para; sin ellos, deja la relación del R23f y quita lo demás.
-- sin usuario: las dos funciones internas solo las llama conta-cegid-mandar (service_role); la relación sí se lee como a1.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23k: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_qbo_partir_linea(uuid,bigint,bigint,integer,bigint,bigint,text)') is null then raise exception 'PRUEBA R23k · 0: falta la 20261130T2010 delante.'; end if;
end $$;
set local statement_timeout = '300s';
create temp table _r23k (k text primary key, v text) on commit drop;
grant all on _r23k to authenticated;

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid; i int; v_id uuid;
begin
  select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
  insert into _r23k values ('empresa', v_e::text);
  delete from public.conta_cegid_incidencia where company_id = v_e and mes = '2031-11';
  delete from public.conta_gc_cobro where company_id = v_e and fecha >= '2031-11-01' and fecha < '2031-12-01';
  delete from public.conta_banco_cobro where company_id = v_e and mes = '2031-11-01';
  delete from public.conta_banco_cobro_tarjeta where company_id = v_e and pagado_en >= '2031-10-31' and pagado_en < '2031-12-01';
  delete from public.conta_factura_pendiente where company_id = v_e and (mes >= '2031-01-01' or resuelto_mes >= '2031-01-01');
  delete from public.conta_factura_sumied_mes where company_id = v_e and mes = '2031-11';
  for i in 931..935 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23k ' || i, 'B00009' || i) returning id into v_p;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, i);
  end loop;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values
    (v_e, 'PR23K-G1', v_acc, 'paid_out', '2031-11-04', 145.20, 'EUR'),
    (v_e, 'PR23K-G2', v_acc, 'paid_out', '2031-11-04', 24.20, 'EUR'),
    (v_e, 'PR23K-G3', v_acc, 'paid_out', '2031-11-04', 60.50, 'EUR');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  values (v_e, v_acc, 'PR23K-G1', '2031-11', 931, 7, '00001', '1', 'GESTORIA MENSUAL PRUEBA', 120, 145.20, 'mandada', 'Prueba R23k') returning id into v_id;
  insert into _r23k values ('g1', v_id::text);
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  values (v_e, v_acc, 'PR23K-G2', '2031-11', 933, 8, '0008', '1', 'GESTION LABORAL TRABAJADOR DE PRUEBA', 20, 24.20, 'mandada', 'Prueba R23k') returning id into v_id;
  insert into _r23k values ('g2', v_id::text);
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_por, retirada_incidencia)
  values (v_e, v_acc, 'PR23K-G3', '2031-11', 935, null, '00001', '1', 'GESTORIA MENSUAL PRUEBA', 50, 60.50, 'mandada', 'Prueba R23k', now(), 'Prueba R23k', 9) returning id into v_id;
  insert into _r23k values ('g3', v_id::text);
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
  values (v_e, v_acc, '2031-11', now(), 'Prueba R23k', 1, 6050, 0);
end $$;

create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23k · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
create function pg_temp.rel() returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  r := public.conta_qbo_relacion_del_mes((select v::uuid from _r23k where k = 'empresa'), '2031-11-01');
  perform set_config('request.jwt.claims', '', true);
  return r;
end $$;

-- 1 · Antes
do $$
declare r jsonb := pg_temp.rel();
begin
  if (r->>'cobrado_cent')::bigint <> 22990 or (r->>'con_factura_nueva_cent')::bigint <> 22990 or not (r->>'cuadra')::boolean then
    raise exception 'R23k · 1: antes no cuadra como se espera (%).', r->>'frase'; end if;
  insert into _r23k values ('huella_antes', (r->>'cobrado_cent') || '|' || (r->>'diferencia_cent'));
  raise notice 'R23k · 1: antes, %. OK', r->>'frase';
end $$;

-- 2 · Repartir 145,20 en 72,60 + 72,60
do $$
declare v_id uuid; r jsonb; v_n int;
begin
  v_id := public._conta_qbo_partir_linea((select v::uuid from _r23k where k = 'g1'), 7260, 6000, 932, 7260, 6000, 'Prueba R23k');
  if not exists (select 1 from public.conta_cegid_incidencia where id = v_id and gc_cobro_id = 'PR23K-G1:reparto' and cliente = 932 and total = 72.60 and base = 60
                   and estado = 'mandando' and incidencia is null and retirada_at is null) then raise exception 'R23k · 2: la parte nueva no es como se espera.'; end if;
  if not exists (select 1 from public.conta_cegid_incidencia where id = (select v::uuid from _r23k where k = 'g1') and total = 72.60 and base = 60 and cliente = 931 and incidencia = 7) then
    raise exception 'R23k · 2: la línea de antes no se ha quedado con 72,60.'; end if;
  r := pg_temp.rel();
  if (r->>'cobrado_cent') || '|' || (r->>'diferencia_cent') <> (select v from _r23k where k = 'huella_antes') or not (r->>'cuadra')::boolean
     or (r->>'con_factura_nueva_cent')::bigint <> 22990 then raise exception 'R23k · 2: la relación ya no cuadra igual (%).', r->>'frase'; end if;
  select count(*) into v_n from jsonb_array_elements(r->'facturas') f where f->>'estado' = 'por_emitir' and (f->>'cliente')::int in (931, 932) and (f->>'total_cent')::bigint = 7260;
  if v_n <> 2 then raise exception 'R23k · 2: las facturas por emitir del 931 y del 932 no son de 72,60 (% de 2).', v_n; end if;
  if (select (c->>'nueva_cent')::bigint from jsonb_array_elements(r->'cobros') c where c->>'clave' = 'PR23K-G1') <> 14520 then
    raise exception 'R23k · 2: el cobro repartido no sale entero con factura nueva.'; end if;
  raise notice 'R23k · 2: repartido 72,60 + 72,60; la relación, igual: %. OK', r->>'frase';
end $$;

-- 3 · Lo que para
do $$ begin
  if not pg_temp.para(format('select public._conta_qbo_partir_linea(%L, 7260, 6000, 932, 7260, 6000, %L)', (select v from _r23k where k = 'g1'), 'x'), '%ya está repartido%') then
    raise exception 'R23k · 3: se ha repartido dos veces.'; end if;
  if not pg_temp.para(format('select public._conta_qbo_partir_linea(%L, 1210, 1000, 934, 1200, 1000, %L)', (select v from _r23k where k = 'g2'), 'x'), '%no suman%') then
    raise exception 'R23k · 3: unas partes que no suman se han aceptado.'; end if;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien)
  values ('c01a0000-0000-4000-8000-00000000000a', (select v::uuid from _r23k where k = 'empresa'), '2031-11-01', 933, '1', 'PR23K-G2', 'servicio', '{"mes": "2031-10"}', 'Prueba R23k');
  if not pg_temp.para(format('select public._conta_qbo_partir_linea(%L, 1210, 1000, 934, 1210, 1000, %L)', (select v from _r23k where k = 'g2'), 'x'), '%corrección o un suplido%') then
    raise exception 'R23k · 3: se ha repartido una línea con una corrección viva.'; end if;
  raise notice 'R23k · 3: dos veces, partes que no suman y con corrección: para. OK';
end $$;

-- 4 · Ya retirada de Cegid
do $$
declare v_id uuid;
begin
  v_id := public._conta_qbo_partir_linea((select v::uuid from _r23k where k = 'g3'), 3025, 2500, 934, 3025, 2500, 'Prueba R23k');
  if not exists (select 1 from public.conta_cegid_incidencia where id = v_id and estado = 'mandada' and retirada_at is not null and incidencia is null) then
    raise exception 'R23k · 4: la parte de una línea retirada no va retirada.'; end if;
  if (select retiradas from public.conta_factura_sumied_mes where company_id = (select v::uuid from _r23k where k = 'empresa') and mes = '2031-11') <> 2 then
    raise exception 'R23k · 4: el mes no cuenta la retirada de más.'; end if;
  raise notice 'R23k · 4: la parte de una línea retirada, retirada, y el mes cuenta 2. OK';
end $$;

-- 5 · Cambiar el cliente (lo que hace la base al acabar)
do $$
declare e uuid := (select v::uuid from _r23k where k = 'empresa'); r jsonb; x jsonb;
begin
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, quien)
  values ('c01a0000-0000-4000-8000-00000000000a', e, '2031-11-01', '1', 933, 24.20, 'bien', 'Prueba R23k');
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien)
  values ('c01a0000-0000-4000-8000-00000000000a', e, '2031-11-01', '1', 229.90, 3, 'Prueba R23k');
  update public.conta_cegid_incidencia set cliente = 934 where id = (select v::uuid from _r23k where k = 'g2');
  x := public._conta_qbo_cambio_apuntar(e, '2031-11', '1', 'cambiar', 933, 934, array['PR23K-G2'], 2420, 'Prueba R23k');
  if (x->>'correcciones')::int <> 1 or (x->>'revisiones')::int <> 1 or (x->>'visto_bueno')::int <> 1 then raise exception 'R23k · 5: no ha movido o invalidado lo que toca (%).', x; end if;
  if not exists (select 1 from public.conta_factura_correccion where company_id = e and clave = 'PR23K-G2' and cliente = 934 and deshecho_at is null) then
    raise exception 'R23k · 5: la corrección no se ha ido con la línea.'; end if;
  if exists (select 1 from public.conta_factura_revision where company_id = e and mes = '2031-11-01' and cliente = 933 and sustituido_at is null)
     or exists (select 1 from public.conta_factura_visto_bueno where company_id = e and mes = '2031-11-01' and sustituido_at is null) then
    raise exception 'R23k · 5: la revisión o el visto bueno siguen valiendo.'; end if;
  if (select count(*) from public.conta_qbo_cambio_cliente where company_id = e and tipo = 'cambiar' and de = 933 and a = 934) <> 1 then raise exception 'R23k · 5: no está apuntado.'; end if;
  r := pg_temp.rel();
  if (r->>'cobrado_cent') || '|' || (r->>'diferencia_cent') <> (select v from _r23k where k = 'huella_antes') or not (r->>'cuadra')::boolean then
    raise exception 'R23k · 5: la relación ya no cuadra igual (%).', r->>'frase'; end if;
  raise notice 'R23k · 5: cambiado de cliente: la corrección con la línea, la revisión y el visto bueno sin valer, apuntado; la relación, igual. OK';
end $$;

-- 6 · La vuelta atrás
savepoint vuelta;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2010_r23k_cambiar_y_repartir.down.sql
\set vuelta_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint vuelta;
\if :vuelta_fallo
\echo 'R23k · 6: con cambios apuntados y cobros repartidos, la vuelta atrás para. OK'
\else
do $$ begin raise exception 'R23k · 6: la vuelta atrás no ha parado con cambios apuntados.'; end $$;
\endif
delete from public.conta_qbo_cambio_cliente;
delete from public.conta_cegid_incidencia where gc_cobro_id like 'PR23K-%:reparto';
\i supabase/vuelta-atras/20261130T2010_r23k_cambiar_y_repartir.down.sql
do $$ begin
  if to_regclass('public.conta_qbo_cambio_cliente') is not null or to_regprocedure('public._conta_qbo_partir_linea(uuid,bigint,bigint,integer,bigint,bigint,text)') is not null then
    raise exception 'R23k · 6: la vuelta atrás no ha quitado lo suyo.'; end if;
  if position(':reparto' in pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure)) > 0 then
    raise exception 'R23k · 6: la relación no ha vuelto a la del R23f.'; end if;
  raise notice 'R23k · 6: la vuelta atrás deja la relación del R23f y quita lo demás. OK';
end $$;

rollback;
