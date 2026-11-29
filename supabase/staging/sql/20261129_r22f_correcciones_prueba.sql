-- supabase/staging/sql/20261129_r22f_correcciones_prueba.sql
--
-- SOLO STAGING. Prueba del R22f · PR 1 (20261129T0015_r22f_correcciones), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que añade: public.conta_factura_correccion,
-- public.conta_factura_correccion_guardar y public.conta_factura_correccion_deshacer.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como el usuario del núcleo. Todo inventado (T11). Por
-- sus caminos, con dos líneas mandadas de noviembre del cliente 101: una de laboral (40,00 € de base, 48,40 €
-- cobrados) y un trámite de 1.000,00 € cobrado con tarjeta:
--   1. Sin cambiar nada, con un mes de después de la factura, con trabajadores que no suman la base, en una línea que no
--      está mandada, con un tipo que no existe (o el de «a quién», que aún no) y «no se factura» sin motivo: no.
--   2. El servicio y el mes: queda con lo corregido, quién y cuándo.
--   3. Los trabajadores (20,00 + 20,00 = la base): sustituye a la de antes, que queda guardada; una viva.
--   4. «No se factura» (ya facturado, con la factura; no es de un cliente, con qué es).
--   5. «Deshacer»: queda deshecha, sin borrarse; dos veces, no.
--   6. La factura corregida se revisa y se da por buena como cualquier otra: el visto bueno sigue igual.
--   7. Lo que ve otra cuenta: nada; y nadie escribe en la tabla sin las funciones.
--   8. La vuelta atrás (el fichero de verdad): sin la tabla ni las funciones; la revisión, el visto bueno y los suplidos siguen.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R22f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_factura_correccion') is null or to_regprocedure('public.conta_factura_correccion_guardar(uuid,date,text,int,text,text,jsonb)') is null
     or to_regprocedure('public.conta_factura_correccion_deshacer(uuid,date,text,int,text,text)') is null then
    raise exception 'PRUEBA R22f · 0: falta la 20261129T0015 delante.';
  end if;
  if to_regprocedure('public.conta_factura_revisar(uuid,date,text,int,numeric,text,text)') is null then
    raise exception 'PRUEBA R22f · 0: falta la 20261128T1925 (R22b) en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- Las dos líneas mandadas (inventadas) del cliente 101.
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, origen_clave)
select c.id, c.account_id, 'PM000PRUEBA0001', '2026-11', 101, 9101, '0008', '1', 'GESTION LABORAL ANA PRUEBA - LUIS EJEMPLO', 40.00, 48.40, 'mandada', 'PM000PRUEBA0001'
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, origen_clave)
select c.id, c.account_id, 'tpv:2026-11-05T08:37:18Z|1000.00', '2026-11', 101, 9102, '0039', '1', 'OTROS TRAMITES PRUEBA', 826.45, 1000.00, 'mandada', 'tpv:2026-11-05T08:37:18Z|1000.00'
  from public.company c where c.id = 'c0e20000-0000-4000-8000-0000000000e3';

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Lo que no se acepta
do $$ begin
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'servicio', '{}'::jsonb);
    raise exception 'PRUEBA R22f · 1: una corrección sin cambiar nada';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'servicio', '{"mes":"2026-12"}'::jsonb);
    raise exception 'PRUEBA R22f · 1: un mes de después de la factura';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'servicio',
      '{"trabajadores":[{"nombre":"Ana Prueba","importe":20},{"nombre":"Luis Ejemplo","importe":24.2}]}'::jsonb);
    raise exception 'PRUEBA R22f · 1: trabajadores que no suman la base';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 102, 'PM000PRUEBA0001', 'servicio', '{"mes":"2026-10"}'::jsonb);
    raise exception 'PRUEBA R22f · 1: una corrección en una línea de otro cliente';
  exception when sqlstate 'P0002' then null; end;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'cliente', '{"cliente":102}'::jsonb);
    raise exception 'PRUEBA R22f · 1: «a quién se factura», que aún no';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'no_se_factura', '{"motivo":"ya_facturado"}'::jsonb);
    raise exception 'PRUEBA R22f · 1: ya facturado sin la factura';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'no_se_factura', '{"motivo":"otro"}'::jsonb);
    raise exception 'PRUEBA R22f · 1: no se factura sin motivo';
  exception when sqlstate '22023' then null; end;
  if exists (select 1 from public.conta_factura_correccion) then raise exception 'PRUEBA R22f · 1: quedó algo apuntado'; end if;
  raise notice 'PRUEBA R22f · 1 OK: sin cambiar nada, otro mes, trabajadores que no suman, otra línea, otro tipo o sin motivo, no';
end $$;

-- 2 · El servicio y el mes
do $$ declare r jsonb; v public.conta_factura_correccion; begin
  r := public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'servicio', '{"concepto":"0008","mes":"2026-09"}'::jsonb);
  select * into v from public.conta_factura_correccion where id = (r->>'id')::uuid;
  if v.tipo <> 'servicio' or v.datos <> '{"concepto":"0008","mes":"2026-09"}'::jsonb or v.quien is null or v.at is null or v.deshecho_at is not null then raise exception 'PRUEBA R22f · 2: %', to_jsonb(v); end if;
  if r->>'frase' <> 'Apuntada la corrección de la línea en la factura del cliente 101.' then raise exception 'PRUEBA R22f · 2: la frase: %', r->>'frase'; end if;
  raise notice 'PRUEBA R22f · 2 OK: el servicio y el mes, con quién y cuándo';
end $$;

-- 3 · Los trabajadores: sustituye a la de antes
do $$ declare r jsonb; begin
  r := public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'servicio',
    '{"mes":"2026-10","trabajadores":[{"nombre":"  Ana   Prueba ","importe":"20.00"},{"nombre":"Luis Ejemplo","importe":20}]}'::jsonb);
  if (select count(*) from public.conta_factura_correccion where cliente = 101 and tipo = 'servicio') <> 2
     or (select count(*) from public.conta_factura_correccion where cliente = 101 and tipo = 'servicio' and deshecho_at is null) <> 1
     or (select datos from public.conta_factura_correccion where id = (r->>'id')::uuid)
        <> '{"mes":"2026-10","trabajadores":[{"nombre":"Ana Prueba","importe":20.00},{"nombre":"Luis Ejemplo","importe":20.00}]}'::jsonb then
    raise exception 'PRUEBA R22f · 3: no sustituye a la de antes o no guarda los trabajadores: %', (select datos from public.conta_factura_correccion where id = (r->>'id')::uuid);
  end if;
  raise notice 'PRUEBA R22f · 3 OK: los trabajadores suman la base y sustituyen a lo de antes, que queda guardado';
end $$;

-- 4 · No se factura
do $$ declare r jsonb; begin
  r := public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 'no_se_factura', '{"motivo":"ya_facturado","factura":" 2026/1/0412 "}'::jsonb);
  if r->>'frase' <> 'Apuntado: la línea no se factura, ya está en la 2026/1/0412. Sale de la factura del cliente 101.' then raise exception 'PRUEBA R22f · 4: la frase: %', r->>'frase'; end if;
  r := public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 'no_se_factura', '{"motivo":"no_es_cliente","frase":"Devolución de una fianza"}'::jsonb);
  if (select datos from public.conta_factura_correccion where id = (r->>'id')::uuid) <> '{"motivo":"no_es_cliente","frase":"Devolución de una fianza"}'::jsonb
     or (select count(*) from public.conta_factura_correccion where tipo = 'no_se_factura' and deshecho_at is null) <> 1
     or (select count(*) from public.conta_factura_correccion where tipo = 'servicio' and deshecho_at is null) <> 1 then
    raise exception 'PRUEBA R22f · 4: no se factura no queda como se dijo';
  end if;
  raise notice 'PRUEBA R22f · 4 OK: no se factura, ya facturado o no es de un cliente; una viva por línea y tipo';
end $$;

-- 5 · Deshacer
do $$ declare r jsonb; begin
  r := public.conta_factura_correccion_deshacer('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 'no_se_factura');
  if r->>'frase' <> 'Deshecho: la línea vuelve a la factura del cliente 101.' then raise exception 'PRUEBA R22f · 5: la frase: %', r->>'frase'; end if;
  if exists (select 1 from public.conta_factura_correccion where tipo = 'no_se_factura' and deshecho_at is null)
     or (select count(*) from public.conta_factura_correccion where tipo = 'no_se_factura') <> 2 then raise exception 'PRUEBA R22f · 5: no queda deshecha o se borró'; end if;
  begin
    perform public.conta_factura_correccion_deshacer('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'tpv:2026-11-05T08:37:18Z|1000.00', 'no_se_factura');
    raise exception 'PRUEBA R22f · 5: deshace una corrección que no hay';
  exception when sqlstate 'P0002' then null; end;
  raise notice 'PRUEBA R22f · 5 OK: deshacer la deja deshecha, sin borrarla; dos veces, no';
end $$;

-- 6 · La factura corregida se revisa y se da por buena como cualquier otra
do $$ declare r jsonb; begin
  perform public.conta_factura_revisar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 1048.40, 'bien', null);
  r := public.conta_factura_revision_todo_correcto('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 1048.40, 1);
  if not exists (select 1 from public.conta_factura_visto_bueno where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and mes = date '2026-11-01' and serie = '1'
                 and sustituido_at is null and total = 1048.40 and facturas = 1 and id::text = r->>'id') then
    raise exception 'PRUEBA R22f · 6: sin el visto bueno: %', r;
  end if;
  raise notice 'PRUEBA R22f · 6 OK: con una corrección, la factura se revisa y QBO da el visto bueno igual';
end $$;

-- 7 · Otra cuenta no ve nada; nadie escribe en la tabla sin las funciones
do $$ begin
  begin
    insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos)
    values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', 999, '1', 'x', 'servicio', '{}');
    raise exception 'PRUEBA R22f · 7: se escribe sin la función';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-00000000ffff","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.conta_factura_correccion) then raise exception 'PRUEBA R22f · 7: otra cuenta ve algo'; end if;
  begin
    perform public.conta_factura_correccion_guardar('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'servicio', '{"mes":"2026-10"}'::jsonb);
    raise exception 'PRUEBA R22f · 7: otra cuenta corrige';
  exception when others then
    if sqlerrm like 'PRUEBA R22f%' then raise; end if;
  end;
  begin
    perform public.conta_factura_correccion_deshacer('c0e20000-0000-4000-8000-0000000000e3', date '2026-11-01', '1', 101, 'PM000PRUEBA0001', 'servicio');
    raise exception 'PRUEBA R22f · 7: otra cuenta deshace';
  exception when others then
    if sqlerrm like 'PRUEBA R22f%' then raise; end if;
  end;
  raise notice 'PRUEBA R22f · 7 OK: otra cuenta no ve, no corrige ni deshace; nadie escribe sin las funciones';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 8 · La vuelta atrás, el fichero de verdad
\i supabase/vuelta-atras/20261129T0015_r22f_correcciones.down.sql
do $$ begin
  if to_regclass('public.conta_factura_correccion') is not null
     or to_regprocedure('public.conta_factura_correccion_guardar(uuid,date,text,int,text,text,jsonb)') is not null
     or to_regprocedure('public.conta_factura_correccion_deshacer(uuid,date,text,int,text,text)') is not null then
    raise exception 'PRUEBA R22f · 8: la vuelta atrás dejó algo';
  end if;
  if to_regclass('public.conta_factura_revision') is null or to_regclass('public.conta_factura_visto_bueno') is null or to_regclass('public.conta_factura_suplido') is null then
    raise exception 'PRUEBA R22f · 8: la vuelta atrás se llevó la revisión, el visto bueno o los suplidos';
  end if;
  raise notice 'PRUEBA R22f · 8 OK: sin la tabla ni las funciones; la revisión, el visto bueno y los suplidos siguen';
end $$;

rollback;
