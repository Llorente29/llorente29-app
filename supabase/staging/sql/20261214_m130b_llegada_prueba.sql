-- supabase/staging/sql/20261214_m130b_llegada_prueba.sql
--
-- SOLO STAGING. Prueba del M130b (20261214T1310_m130b_llegada_recibidas), que el ensayo de staging pone delante en la misma
-- sesión (detrás de la 1045 y la 1046). Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade la 1310: la tabla public.conta_estimacion_llegada (con las recibidas ya guardadas dentro) y la función
-- public._conta_estimacion_llegada_poner. Lo que cambia: el disparador conta_estimacion_grupo_llegada en
-- public.conta_estimacion_grupo (al guardar una recibida la primera vez, apunta su llegada).
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos:
--   1. Las ya guardadas: todas tienen su llegada, y nunca después de su último guardado.
--   2. Guardar una recibida: su llegada es la de ese guardado («al_guardar»). Una emitida no lleva llegada.
--   3. Volver a guardarla (Guardar otra vez, Guardar las marcadas): su llegada no cambia; su último guardado, sí.
--   4. Quitarla de los libros y guardarla otra vez: su llegada no cambia.
--   5. Sin ser de la cuenta, no ve las llegadas.
--   6. La vuelta atrás (el fichero de verdad): fuera la tabla y el disparador; lo guardado se queda.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA M130b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_estimacion_llegada') is null or to_regprocedure('public._conta_estimacion_llegada_poner()') is null then
    raise exception 'PRUEBA M130b · 0: falta la 20261214T1310 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · La empresa en estimación, su actividad, un proveedor y dos recibidas propuestas (inventadas)
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values ('a130b000-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA M130B',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130) values ('gastos', '18', 'OTROS SERVICIOS EXTERIORES', 'Otros servicios exteriores', '02')
  on conflict (tipo, codigo) do nothing;
  insert into public.supplier (id, account_id, name, tax_id) values ('a130b000-0000-4000-8000-0000000000b1', a, 'PROVEEDOR DE PRUEBA M130B', 'B00000131');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
    tax_base_total, tax_total, grand_total, needs_review, created_by_name)
  values ('a130b000-0000-4000-8000-0000000000f1', a, emp, 'a130b000-0000-4000-8000-0000000000b1', 'invoice', 'M130B-1', '2026-09-10', 'en_revision', 'ocr', 100, 21, 121, false, 'Folvy'),
         ('a130b000-0000-4000-8000-0000000000f2', a, emp, 'a130b000-0000-4000-8000-0000000000b1', 'invoice', 'M130B-2', '2026-09-12', 'en_revision', 'ocr', 50, 10.5, 60.5, false, 'Folvy');
end $$;
set constraints all immediate;

-- 1 · Las ya guardadas (antes de esta prueba): todas con su llegada, nunca después de su último guardado
do $$ begin
  if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida'
              and not exists (select 1 from public.conta_estimacion_llegada l where l.documento_id = g.documento_id)) then
    raise exception 'PRUEBA M130b · 1: hay recibidas guardadas sin su llegada.';
  end if;
  if exists (select 1 from public.conta_estimacion_grupo g join public.conta_estimacion_llegada l on l.documento_id = g.documento_id
              where g.documento = 'recibida' and l.llegada_en > g.cambiado_en) then
    raise exception 'PRUEBA M130b · 1: alguna llegada es posterior a su último guardado.';
  end if;
  if exists (select 1 from public.conta_estimacion_llegada l join public.conta_estimacion_grupo g on g.documento_id = l.documento_id
               join public.supplier_invoice si on si.id = l.documento_id
              where l.medida = 'creacion_de_la_recibida' and l.llegada_en <> si.created_at) then
    raise exception 'PRUEBA M130b · 1: una ya guardada no lleva la creación de su recibida.';
  end if;
  raise notice 'M130b · 1 · las ya guardadas: todas con su llegada (%: % de la creación, % del último guardado) ✓',
    (select count(*) from public.conta_estimacion_llegada), (select count(*) from public.conta_estimacion_llegada where medida = 'creacion_de_la_recibida'),
    (select count(*) from public.conta_estimacion_llegada where medida = 'ultimo_guardado');
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 2 · Guardar: su llegada, la de ese guardado
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f1 constant uuid := 'a130b000-0000-4000-8000-0000000000f1'; l record;
begin
  perform public.conta_estimacion_guardar(emp, 'recibida', f1, '18', 'a130b000-0000-4000-8000-0000000000a1', null, 'Prueba M130b');
  select * into l from public.conta_estimacion_llegada where documento_id = f1;
  if l is null or l.medida <> 'al_guardar' or l.llegada_en <> (select cambiado_en from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = f1) then
    raise exception 'PRUEBA M130b · 2: guardar no apunta su llegada: %', row_to_json(l);
  end if;
  raise notice 'M130b · 2 · guardar: su llegada es la de ese guardado ✓';
end $$;

-- 3 · La llegada fue en el 3T (como si se hubiera guardado entonces); volver a guardarla hoy no la mueve
reset role;
update public.conta_estimacion_llegada set llegada_en = '2026-09-15 10:00:00+02' where documento_id = 'a130b000-0000-4000-8000-0000000000f1';
update public.conta_estimacion_grupo set cambiado_en = '2026-09-15 10:00:00+02' where documento = 'recibida' and documento_id = 'a130b000-0000-4000-8000-0000000000f1';
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f1 constant uuid := 'a130b000-0000-4000-8000-0000000000f1';
begin
  perform public.conta_estimacion_guardar(emp, 'recibida', f1, '18', 'a130b000-0000-4000-8000-0000000000a1', null, 'Prueba M130b · otra vez');
  if (select cambiado_en from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = f1) <= '2026-09-15 10:00:00+02' then
    raise exception 'PRUEBA M130b · 3: volver a guardar no cambia el último guardado (la prueba no mide nada)';
  end if;
  perform public.conta_estimacion_guardar_varias(emp, 'recibida', jsonb_build_array(jsonb_build_object('id', f1, 'grupo', '18')), 'Prueba M130b · marcadas');
  if (select llegada_en from public.conta_estimacion_llegada where documento_id = f1) <> '2026-09-15 10:00:00+02' then
    raise exception 'PRUEBA M130b · 3: volver a guardar mueve la llegada';
  end if;
  raise notice 'M130b · 3 · volver a guardar: la llegada sigue en el 3T ✓';
end $$;

-- 4 · Quitarla de los libros y guardarla otra vez: la llegada no cambia
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; f1 constant uuid := 'a130b000-0000-4000-8000-0000000000f1';
begin
  perform public.conta_estimacion_quitar_varias(emp, 'recibida', array[f1]);
  if exists (select 1 from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = f1) then raise exception 'PRUEBA M130b · 4: no la quita'; end if;
  perform public.conta_estimacion_guardar(emp, 'recibida', f1, '18', 'a130b000-0000-4000-8000-0000000000a1', null, 'Prueba M130b · de nuevo');
  if (select llegada_en || ' ' || medida from public.conta_estimacion_llegada where documento_id = f1) <> (timestamptz '2026-09-15 10:00:00+02') || ' al_guardar' then
    raise exception 'PRUEBA M130b · 4: quitar y guardar otra vez mueve la llegada';
  end if;
  raise notice 'M130b · 4 · quitar y volver a guardar: la llegada no cambia ✓';
end $$;

-- 5 · Sin ser de la cuenta, no ve las llegadas
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from public.conta_estimacion_llegada) <> 0 then raise exception 'PRUEBA M130b · 5: otro ve las llegadas de la cuenta'; end if;
  begin insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
        values ('a130b000-0000-4000-8000-0000000000f2', 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', now(), 'al_guardar');
        raise exception 'PRUEBA M130b · 5: escribe una llegada a mano';
  exception when insufficient_privilege then null; end;
  raise notice 'M130b · 5 · sin ser de la cuenta: no ve ni escribe ✓';
end $$;
reset role;

-- 6 · La vuelta atrás (el fichero de verdad): fuera la tabla, la función y el disparador; lo guardado se queda
create temporary table m130b_antes as select count(*) n from public.conta_estimacion_grupo;
\i supabase/vuelta-atras/20261214T1310_m130b_llegada_recibidas.down.sql
do $$ begin
  if to_regclass('public.conta_estimacion_llegada') is not null or to_regprocedure('public._conta_estimacion_llegada_poner()') is not null
     or exists (select 1 from pg_trigger where tgname = 'conta_estimacion_grupo_llegada') then
    raise exception 'PRUEBA M130b · 6: la vuelta atrás deja algo';
  end if;
  if (select count(*) from public.conta_estimacion_grupo) <> (select n from m130b_antes) then raise exception 'PRUEBA M130b · 6: la vuelta atrás toca lo guardado'; end if;
  raise notice 'M130b · 6 · vuelta atrás: fuera la tabla y el disparador; lo guardado se queda ✓';
end $$;

rollback;
