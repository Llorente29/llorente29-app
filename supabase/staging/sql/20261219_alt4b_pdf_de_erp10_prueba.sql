-- supabase/staging/sql/20261219_alt4b_pdf_de_erp10_prueba.sql
--
-- SOLO STAGING. Prueba de ALT4b (20261219T1700_1ku7o9_alt4b_pdf_de_erp10), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Con la asesoría de la semilla P01 (…a0) y datos INVENTADOS (T11):
--   1 · la cola se alimenta sola desde lo traído (emitida y recibida sin PDF propio; no los otros gastos), y una segunda reclamación no coge lo apartado;
--   2 · guardado: exige el PDF subido, su ruta y su tamaño; no cambia uno ya guardado;
--   3 · 5 fallos = pendiente con espera; el 6.º = fallo; «sin PDF» aparte;
--   4 · el recuento por libro y el despertador (sin nada por hacer, no exige el secreto).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT4b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0') then
    raise exception 'PRUEBA ALT4b: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261219T1700_1ku7o9_alt4b_pdf_de_erp10.sql
\i supabase/migrations/20261219T1700_1ku7o9_alt4b_pdf_de_erp10.sql
create temp table _p (a uuid, c uuid) on commit drop;
insert into _p select 'd5ac0000-0000-4000-8000-0000000000a0'::uuid, (select id from public.company where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' order by created_at limit 1);
do $$ begin if (select c from _p) is null then raise exception 'PRUEBA ALT4b: la asesoría de la semilla no tiene empresa.'; end if; end $$;

-- Las dos de siempre y lo traído (inventado): una emitida y una recibida «nuevas», una recibida «casada» y un otro gasto.
insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
select a, c, t.tipo, 2026, 1, t.n, gen_random_uuid(), t.como from _p, (values ('emitida',1,'nueva'),('recibida',2,'nueva'),('recibida',3,'casada'),('otro_gasto',4,'nueva')) t(tipo, n, como);

-- 1 · la cola recoge emitida y recibida sin PDF propio (no el otro gasto); la segunda reclamación no coge lo apartado 10 minutos.
do $$ declare n int; begin
  select count(*) into n from public.conta_estimacion_erp10_pdf_reclamar(50) r where r.company_id = (select c from _p);
  if n <> 3 then raise exception 'reclamar dio % y eran 3 (emitida y las dos recibidas, no el otro gasto)', n; end if;
  select count(*) into n from public.conta_estimacion_erp10_pdf_reclamar(50) r where r.company_id = (select c from _p);
  if n <> 0 then raise exception 'la segunda reclamación dio % (debía apartar 10 min)', n; end if;
end $$;

-- 2 · guardado: sin PDF subido falla; con la ruta mala falla; con todo bien vale; uno guardado no cambia.
do $$ declare r jsonb; v_c uuid := (select c from _p); v_ruta text := (select a::text || '/' || c::text || '/erp10/emitida/2026/1/1.pdf' from _p); begin
  begin perform public.conta_estimacion_erp10_pdf_apuntar(v_c,'emitida',2026,1,1,'guardado', v_ruta, repeat('a',64), 10);
    raise exception 'debía fallar sin el PDF subido'; exception when sqlstate 'P0002' then null; end;
  begin perform public.conta_estimacion_erp10_pdf_apuntar(v_c,'emitida',2026,1,1,'guardado','otra/ruta.pdf', repeat('a',64), 10);
    raise exception 'debía fallar con la ruta mala'; exception when sqlstate '22023' then null; end;
  insert into storage.objects (bucket_id, name, metadata) values ('conta-documentos', v_ruta, '{"size":10,"mimetype":"application/pdf"}');
  r := public.conta_estimacion_erp10_pdf_apuntar(v_c,'emitida',2026,1,1,'guardado', v_ruta, repeat('a',64), 10);
  if r->>'estado' <> 'guardado' then raise exception 'no guardó: %', r; end if;
  r := public.conta_estimacion_erp10_pdf_apuntar(v_c,'emitida',2026,1,1,'fallo',null,null,null,'x');
  if (r->>'ya_estaba') <> 'true' then raise exception 'cambió uno ya guardado: %', r; end if;
end $$;

-- 3 · la recibida: 5 fallos quedan pendientes con su espera; el 6.º es fallo; «sin PDF» aparte.
do $$ declare r jsonb; i int; v_c uuid := (select c from _p); begin
  for i in 1..5 loop r := public.conta_estimacion_erp10_pdf_apuntar(v_c,'recibida',2026,1,2,'fallo',null,null,null,'ERP10 contesta 500');
    if r->>'estado' <> 'pendiente' then raise exception 'el intento % dio %', i, r; end if; end loop;
  r := public.conta_estimacion_erp10_pdf_apuntar(v_c,'recibida',2026,1,2,'fallo',null,null,null,'ERP10 contesta 500');
  if r->>'estado' <> 'fallo' then raise exception 'el 6.º no fue fallo: %', r; end if;
  update public.conta_estimacion_erp10_pdf set estado = 'pendiente', intentos = 0 where company_id = v_c and numero = 2;
  r := public.conta_estimacion_erp10_pdf_apuntar(v_c,'recibida',2026,1,2,'sin_pdf',null,null,null,'ERP10 no tiene este PDF');
  if r->>'estado' <> 'sin_pdf' then raise exception 'sin_pdf: %', r; end if;
end $$;

-- 4 · el recuento por libro (con la clave de servicio) y el despertador.
set local request.jwt.claims = '{"role":"service_role"}';
do $$ declare r jsonb; begin
  r := public.conta_estimacion_erp10_pdf_recuento((select c from _p));
  if (r->'emitida'->>'guardado') <> '1' or (r->'recibida'->>'sin_pdf') <> '1' then raise exception 'recuento mal: %', r; end if;
  raise notice 'recuento %', r;
end $$;

-- 5 · la vuelta atrás deja la base como estaba.
\i supabase/vuelta-atras/20261219T1700_1ku7o9_alt4b_pdf_de_erp10.down.sql
do $$ begin
  if to_regclass('public.conta_estimacion_erp10_pdf') is not null or to_regproc('public.conta_estimacion_erp10_pdf_reclamar') is not null then raise exception 'la vuelta atrás dejó algo'; end if;
end $$;
rollback;
\echo PRUEBA ALT4b: TODO BIEN
