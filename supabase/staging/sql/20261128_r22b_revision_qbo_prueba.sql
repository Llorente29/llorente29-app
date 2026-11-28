-- supabase/staging/sql/20261128_r22b_revision_qbo_prueba.sql
--
-- SOLO STAGING. Prueba del R22 · PR 2 (20261128T1925_r22b_revision_qbo), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que añade: public.conta_factura_revision,
-- public.conta_factura_revisar y public.conta_factura_revision_todo_correcto.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como el usuario del núcleo. Todo inventado (T11). Por
-- sus caminos, con dos facturas de noviembre (clientes 101 de 121,00 € y 102 de 181,50 €, total 302,50 €):
--   1. «Hay un error» sin frase, no; con frase, queda con quién y cuándo.
--   2. «Todo correcto» con una factura con error: no, y no da el visto bueno.
--   3. Volver a revisarla («Está bien»): sustituye a la de antes, que queda guardada.
--   4. «Todo correcto» con una sola revisada: no («faltan por revisar»).
--   5. Las dos bien: «Todo correcto» da el visto bueno del paso 4 (conta_factura_visto_bueno), con su total y sus 2.
--   6. Lo que ve otra cuenta: nada; y nadie escribe en la tabla sin las funciones.
--   7. La vuelta atrás (el fichero de verdad): sin la tabla ni las funciones, y el visto bueno sigue.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R22b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_factura_revision') is null or to_regprocedure('public.conta_factura_revisar(uuid,date,text,int,numeric,text,text)') is null then
    raise exception 'PRUEBA R22b · 0: falta la 20261128T1925 delante.';
  end if;
  if to_regprocedure('public.conta_factura_visto_bueno_dar(uuid,date,text,numeric,int)') is null then
    raise exception 'PRUEBA R22b · 0: falta la 20261127T1826 (R21) en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _r22 (k text primary key, valor text) on commit drop;
grant all on _r22 to authenticated;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · «Hay un error»
do $$ declare r jsonb; v public.conta_factura_revision; begin
  begin
    perform public.conta_factura_revisar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 121.00, 'error', '  ');
    raise exception 'PRUEBA R22b · 1: un error sin frase';
  exception when sqlstate '22023' then null; end;
  r := public.conta_factura_revisar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 121.00, 'error', 'El texto dice octubre y es noviembre.');
  insert into _r22 values ('e1', r->>'id');
  select * into v from public.conta_factura_revision where id = (r->>'id')::uuid;
  if v.estado <> 'error' or v.frase <> 'El texto dice octubre y es noviembre.' or v.total <> 121.00 or v.quien is null or v.at is null then raise exception 'PRUEBA R22b · 1: %', to_jsonb(v); end if;
  if r->>'frase' <> 'Apuntado: la factura del cliente 101 tiene un error. Sale en Pendientes.' then raise exception 'PRUEBA R22b · 1: la frase: %', r->>'frase'; end if;
  raise notice 'PRUEBA R22b · 1 OK: sin frase, no; con frase, el error con quién y cuándo';
end $$;

-- 2 · «Todo correcto» con un error
do $$ begin
  perform public.conta_factura_revisar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 102, 181.50, 'bien', null);
  begin
    perform public.conta_factura_revision_todo_correcto('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 302.50, 2);
    raise exception 'PRUEBA R22b · 2: «Todo correcto» con un error';
  exception when sqlstate '55000' then null; end;
  if exists (select 1 from public.conta_factura_visto_bueno where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and mes = date '2026-11-01' and serie = '1' and sustituido_at is null) then
    raise exception 'PRUEBA R22b · 2: dio el visto bueno con un error';
  end if;
  raise notice 'PRUEBA R22b · 2 OK: con un error no hay visto bueno';
end $$;

-- 3 · Volver a revisarla
do $$ declare r jsonb; begin
  r := public.conta_factura_revisar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 121.00, 'bien', null);
  if r->>'frase' <> 'Apuntado: la factura del cliente 101 está bien.' then raise exception 'PRUEBA R22b · 3: la frase: %', r->>'frase'; end if;
  if (select count(*) from public.conta_factura_revision where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and cliente = 101) <> 2
     or (select sustituido_at from public.conta_factura_revision where id = (select valor from _r22 where k = 'e1')::uuid) is null
     or (select estado from public.conta_factura_revision where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and cliente = 101 and sustituido_at is null) <> 'bien' then
    raise exception 'PRUEBA R22b · 3: no sustituye o no guarda la de antes';
  end if;
  raise notice 'PRUEBA R22b · 3 OK: la nueva sustituye a la de antes, que queda guardada';
end $$;

-- 4 · Faltan por revisar
do $$ begin
  begin
    perform public.conta_factura_revision_todo_correcto('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 423.50, 3);
    raise exception 'PRUEBA R22b · 4: «Todo correcto» con una sin revisar';
  exception when sqlstate '55000' then null; end;
  raise notice 'PRUEBA R22b · 4 OK: con facturas sin revisar, no';
end $$;

-- 5 · Todo correcto: el visto bueno del paso 4
do $$ declare r jsonb; v public.conta_factura_visto_bueno; begin
  r := public.conta_factura_revision_todo_correcto('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 302.50, 2);
  select * into v from public.conta_factura_visto_bueno where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and mes = date '2026-11-01' and serie = '1' and sustituido_at is null;
  if v.id is null or v.total <> 302.50 or v.facturas <> 2 or v.quien is null or v.id::text <> r->>'id' then raise exception 'PRUEBA R22b · 5: %', to_jsonb(v); end if;
  if r->>'frase' not like 'QBO da el visto bueno a las 2 facturas. Apuntado: Cegid da 302,50 € en 2 facturas de la serie 1 de noviembre.%' then raise exception 'PRUEBA R22b · 5: la frase: %', r->>'frase'; end if;
  raise notice 'PRUEBA R22b · 5 OK: todas bien, el visto bueno del paso 4 con su total y sus facturas';
end $$;

-- 6 · Otra cuenta no ve nada; nadie escribe en la tabla sin las funciones
do $$ begin
  begin
    insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado)
    values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 999, 1, 'bien');
    raise exception 'PRUEBA R22b · 6: se escribe sin la función';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-00000000ffff","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.conta_factura_revision) then raise exception 'PRUEBA R22b · 6: otra cuenta ve algo'; end if;
  begin
    perform public.conta_factura_revisar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 121.00, 'bien', null);
    raise exception 'PRUEBA R22b · 6: otra cuenta revisa';
  exception when others then
    if sqlerrm like 'PRUEBA R22b%' then raise; end if;
  end;
  raise notice 'PRUEBA R22b · 6 OK: otra cuenta no ve ni revisa; nadie escribe sin las funciones';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 7 · La vuelta atrás, el fichero de verdad
\i supabase/vuelta-atras/20261128T1925_r22b_revision_qbo.down.sql
do $$ begin
  if to_regclass('public.conta_factura_revision') is not null
     or to_regprocedure('public.conta_factura_revisar(uuid,date,text,int,numeric,text,text)') is not null
     or to_regprocedure('public.conta_factura_revision_todo_correcto(uuid,date,text,numeric,int)') is not null then
    raise exception 'PRUEBA R22b · 7: la vuelta atrás dejó algo';
  end if;
  if to_regclass('public.conta_factura_visto_bueno') is null then raise exception 'PRUEBA R22b · 7: la vuelta atrás se llevó el visto bueno'; end if;
  raise notice 'PRUEBA R22b · 7 OK: sin la tabla ni las funciones; el visto bueno sigue';
end $$;

rollback;
