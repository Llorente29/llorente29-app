-- supabase/staging/sql/20261224_c69pce_soc4_primeras_sociedades_prueba.sql
--
-- PRUEBA de SOC4 (20261224T1900_c69pce_soc4_compra_en_otra_empresa.sql y 20261224T1910_c69pce_soc4_primeras_tres.sql). Todo dentro de una transacción que se
-- deshace. Datos inventados.
--   1 · se aplica dos veces: el respaldo es el de antes y solo la llama el servidor; la 1910, sin esas empresas, no hace nada
--   2 · conta_alta_sociedad_empresa: la compra a su nombre que está en otra empresa sin apuntar, y que ERP10 tiene, se descarta allí con su motivo; las demás, no
--   3 · la vuelta atrás
--
-- sin usuario: lo del servidor se llama como service_role, dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SOC4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA SOC4: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '180s';

-- 1 ─────────────────────────────────────────────────────────────────────────────────────
create temp table _s4 on commit drop as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1900_c69pce_soc4_compra_en_otra_empresa'),
                  md5(pg_get_functiondef('public.conta_alta_sociedad_empresa(uuid, uuid, jsonb)'::regprocedure))) as antes,
         (select count(*) from public.supplier_invoice) as facturas;
\i supabase/migrations/20261224T1900_c69pce_soc4_compra_en_otra_empresa.sql
\i supabase/migrations/20261224T1900_c69pce_soc4_compra_en_otra_empresa.sql
\i supabase/migrations/20261224T1910_c69pce_soc4_primeras_tres.sql
do $$ declare f constant text := 'public.conta_alta_sociedad_empresa(uuid, uuid, jsonb)'; begin
  if (select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1900_c69pce_soc4_compra_en_otra_empresa') is distinct from (select antes from _s4) then
    raise exception 'PRUEBA SOC4 · 1: el respaldo no es la función de antes.'; end if;
  if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute') then
    raise exception 'PRUEBA SOC4 · 1: la puede llamar quien no debe, o no el servidor.'; end if;
  if (select count(*) from public.supplier_invoice) <> (select facturas from _s4) then raise exception 'PRUEBA SOC4 · 1: la 1910 ha tocado algo aquí.'; end if;
  raise notice 'PRUEBA SOC4 · 1: dos veces, respaldo y permisos. OK';
end $$;

-- 2 ─────────────────────────────────────────────────────────────────────────────────────
-- Una sociedad leída y comprobada, con ocho facturas en ERP10; y diez papeles en la bandeja de otra empresa del despacho.
delete from public.conta_alta_sociedad;
insert into public.conta_despacho_empresa (account_id, codigo, erp10) values ('d5ac0000-0000-4000-8000-0000000000a0', '99401', '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA SOC4","contabilidad":"general"}');
insert into public.conta_alta_sociedad (id, account_id, codigo, orden, estado, paso, turno, reservada_en, inicio, ejercicios, ficha, comprobacion, ok_por, ok_por_nombre, ok_texto)
values ('50c40000-0000-4000-8000-0000000000e1', 'd5ac0000-0000-4000-8000-0000000000a0', '99401', 1, 'en_curso', 'empresa', '50c40000-0000-4000-8000-0000000000f1', now(), '2026-10-01', '{2025,2026}',
        '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA SOC4","digitos":8}', '{"plan":"pymes"}', 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
insert into public.conta_alta_sociedad_pagina (item_id, que, mes, ejercicio, pagina, filas) values ('50c40000-0000-4000-8000-0000000000e1', 'facturas', '2026-11', '2026', 0,
  '[{"serie":"2","documento":1,"fecha":20261110,"cuenta":"41000001","numero":"A-0001","nif":"C00000000","total":12100},
    {"serie":"2","documento":2,"fecha":20261110,"cuenta":"41000001","numero":"A-0002","nif":"C00000000","total":12100},
    {"serie":"1","documento":3,"fecha":20261110,"cuenta":"43000001","numero":"A-0003","nif":"C00000000","total":12100},
    {"serie":"2","documento":4,"fecha":20261110,"cuenta":"41000001","numero":"A-0006","nif":"C00000000","total":12100},
    {"serie":"2","documento":5,"fecha":20261110,"cuenta":"41000001","numero":"A-0007","nif":"C00000000","total":12100},
    {"serie":"2","documento":6,"fecha":20261110,"cuenta":"41000001","numero":"A-0008","nif":"C00000000","total":12100},
    {"serie":"2","documento":7,"fecha":20261110,"cuenta":"41000001","numero":"A-0009","nif":"C00000000","total":12100},
    {"serie":"2","documento":8,"fecha":20261110,"cuenta":"41000001","numero":"A-0010","nif":"C00000000","total":12100}]');
insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, fiscal_country, is_active)
values ('50c40000-0000-4000-8000-0000000000c1', 'd5ac0000-0000-4000-8000-0000000000a0', 'GESTORIA INVENTADA SOC4', 'D00000000', 'nif_es', 'company', 'ES', true);
insert into public.supplier (id, account_id, name, tax_id) values ('50c40000-0000-4000-8000-0000000000d1', 'd5ac0000-0000-4000-8000-0000000000a0', 'NOTARIA INVENTADA SOC4', 'C00000000');
create function pg_temp.papel(p_n int, p_numero text, p_total numeric, p_destino text, p_estado text default 'en_revision', p_respuesta text default null) returns void language sql as $f$
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, recipient_answer, reading)
  values (('50c40000-0000-4000-8000-0000000001' || lpad(p_n::text, 2, '0'))::uuid, 'd5ac0000-0000-4000-8000-0000000000a0', '50c40000-0000-4000-8000-0000000000c1', '50c40000-0000-4000-8000-0000000000d1', p_numero,
          '2026-11-11', p_estado, 'ocr', round(p_total / 1.21, 2), p_total - round(p_total / 1.21, 2), p_total, p_respuesta,
          jsonb_build_object('factura', jsonb_build_object('proveedor', jsonb_build_object('nif', 'C00000000'), 'destinatario', jsonb_build_object('nif', p_destino, 'nombre', 'INVENTADO')))) $f$;
select pg_temp.papel(1, 'A-0001', 121, 'B00000000'),                            -- la suya: se descarta
       pg_temp.papel(2, 'A-0002', 121, 'D00000000'),                            -- a nombre de la gestoría
       pg_temp.papel(3, 'A-0003', 121, 'B00000000'),                            -- en ERP10 es una venta
       pg_temp.papel(4, 'A-0004', 121, 'B00000000'),                            -- ERP10 no la tiene
       pg_temp.papel(5, 'A-0001', 60.50, 'B00000000'),                          -- otro total
       pg_temp.papel(6, 'A-0006', 121, 'B00000000', 'en_revision', 'es_de_esta'),   -- una persona ya dijo que es de la gestoría
       pg_temp.papel(7, 'A-0007', 121, 'B00000000'),                            -- ya pagada
       pg_temp.papel(8, 'A-0008', 121, 'B00000000'),                            -- sin empresa: se descarta
       pg_temp.papel(9, 'A-0009', 121, 'B00000000'),                            -- el N.I.F. del proveedor, mal leído: se descarta
       pg_temp.papel(10, 'A-0010', 121, 'B00000000');                           -- no se deja descartar: no para el alta
insert into public.supplier_invoice_payment (account_id, invoice_id, paid_on, amount) values ('d5ac0000-0000-4000-8000-0000000000a0', '50c40000-0000-4000-8000-000000000107', '2026-11-20', 10);
update public.supplier_invoice set company_id = null where id = '50c40000-0000-4000-8000-000000000108';
update public.supplier_invoice set reading = jsonb_set(reading, '{factura,proveedor,nif}', '"C00000001"') where id = '50c40000-0000-4000-8000-000000000109';
create function pg_temp.no_se_deja() returns trigger language plpgsql as $f$ begin raise exception 'PRUEBA: no se deja' using errcode = '23514'; end $f$;
create trigger zz_soc4_no_se_deja before update on public.supplier_invoice for each row when (old.id = '50c40000-0000-4000-8000-000000000110') execute function pg_temp.no_se_deja();
set local role service_role;
do $$ declare r jsonb; v text; begin
  r := public.conta_alta_sociedad_empresa('50c40000-0000-4000-8000-0000000000e1', '50c40000-0000-4000-8000-0000000000f1');
  if (r->>'nueva')::boolean is not true then raise exception 'PRUEBA SOC4 · 2: no se crea la empresa: %', r; end if;
  reset role;
  select string_agg(right(id::text, 2), ',' order by id) into v from public.supplier_invoice where id::text like '50c40000-0000-4000-8000-0000000001%' and status = 'descartada';
  if v is distinct from '01,08,09' then raise exception 'PRUEBA SOC4 · 2: descarta %, y eran 01, 08 y 09.', coalesce(v, 'ninguna'); end if;
  select discard_reason || ' · ' || discarded_by_name || ' · ' || status_before_discard into v from public.supplier_invoice where id = '50c40000-0000-4000-8000-000000000101';
  if v is distinct from 'Va a nombre de SOCIEDAD INVENTADA SOC4 y ya está en su contabilidad: el asiento 2/1 de ERP10 · Prueba · en_revision' then raise exception 'PRUEBA SOC4 · 2: el motivo: %', v; end if;
  if (select count(*) from public.supplier_invoice where company_id = '50c40000-0000-4000-8000-0000000000c1' and status = 'en_revision') <> 7 then raise exception 'PRUEBA SOC4 · 2: ha tocado otra.'; end if;
  raise notice 'PRUEBA SOC4 · 2: solo la suya que ERP10 ya tiene, y la que no se deja no para el alta. OK';
end $$;
reset role;

-- 3 ─────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261224T1910_c69pce_soc4_primeras_tres.down.sql
\i supabase/vuelta-atras/20261224T1900_c69pce_soc4_compra_en_otra_empresa.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_alta_sociedad_empresa(uuid, uuid, jsonb)'::regprocedure)) is distinct from (select antes from _s4) then raise exception 'PRUEBA SOC4 · 3: no vuelve a ser la de antes.'; end if;
  if has_function_privilege('authenticated', 'public.conta_alta_sociedad_empresa(uuid, uuid, jsonb)', 'execute') then raise exception 'PRUEBA SOC4 · 3: la vuelta atrás la abre.'; end if;
  raise notice 'PRUEBA SOC4 · 3: la vuelta atrás. OK';
end $$;
rollback;
