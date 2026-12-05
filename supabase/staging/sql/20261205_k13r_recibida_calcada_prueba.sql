-- supabase/staging/sql/20261205_k13r_recibida_calcada_prueba.sql
--
-- SOLO STAGING. Prueba de la K13r (20261205T0930, 0940 y 0950), por sus caminos (regla 10), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. En la gestoría de la cuenta del núcleo (semilla K02), como su usuario; lo
-- que se crea es inventado (T11).
--
--   El código corto (0930):
--     1. El relleno: ningún local, marca ni plataforma se queda sin código, y ninguno se repite dentro de su cuenta.
--     2. Dar de alta un local, dos marcas y una plataforma, y leer los códigos (conta_codigos_cortos): cada uno con su
--        propuesto (el siguiente libre; tres letras sin acentos; si ya están, dos letras y una cifra).
--     3. Cambiarlo a mano (conta_codigo_corto_poner): queda «a_mano»; repetido, raro y de otra cuenta, rechazados;
--        vacío vuelve al propuesto.
--   La plataforma como eje (0940):
--     4. Encenderla en una empresa (como Definiciones › Analítica: upsert del usuario) se admite; un eje raro, no.
--   La prorrata (0950):
--     5. conta_empresa_prorrata: 80 % se guarda; 100 o vacío es sin prorrata; 120 y otra cuenta, rechazados.
--     6. conta_recibida_prorrata: marcarla guarda, deja su rastro y quita el asiento propuesto; otra vez igual, nada;
--        desmarcarla; anulada, no se cambia.
--   7. Las vueltas atrás (0950, 0940 y 0930, en ese orden): quitan lo nuevo y no tocan lo que había.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA K13r: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table _k13r_antes on commit drop as
  select 'l' t, id, name from public.locations union all select 'b', id, name from public.brand union all select 'c', id, name from public.sales_channel;
create temp table _k13r_ejes on commit drop as select company_id, eje, activo from public.conta_eje_analitico;
\i supabase/migrations/20261205T0930_k13r_codigo_corto.sql
\i supabase/migrations/20261205T0940_k13r_eje_plataforma.sql
\i supabase/migrations/20261205T0950_k13r_prorrata.sql
set local statement_timeout = '120s';

-- 1 · El relleno.
do $$
declare n int;
begin
  select count(*) into n from (
    select id from public.locations l where account_id is not null and not exists (select 1 from public.conta_codigo_corto k where k.tabla = 'locations' and k.entity_id = l.id)
    union all select id from public.brand b where not exists (select 1 from public.conta_codigo_corto k where k.tabla = 'brand' and k.entity_id = b.id)
    union all select id from public.sales_channel c where not exists (select 1 from public.conta_codigo_corto k where k.tabla = 'sales_channel' and k.entity_id = c.id)) x;
  if n > 0 then raise exception 'PRUEBA K13r · 1: % locales, marcas o plataformas sin código después del relleno', n; end if;
  raise notice 'PRUEBA K13r · 1: relleno: ninguno sin código (% códigos, todos «propuesto»: %).',
    (select count(*) from public.conta_codigo_corto), (select count(*) from public.conta_codigo_corto where origen = 'propuesto');
end $$;

-- 2 · El alta (sin código) y la lectura, que se lo pone.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
begin
  insert into public.locations (id, account_id, name) values ('c0f13000-0000-4000-8000-0000000000a1', a, 'Local de Prueba K13');
  insert into public.brand (id, account_id, name, slug) values
    ('c0f13000-0000-4000-8000-0000000000b1', a, 'Ñandú Cocina K13', 'prueba-k13-a'),
    ('c0f13000-0000-4000-8000-0000000000b2', a, 'Nanas K13', 'prueba-k13-b');
  insert into public.sales_channel (id, account_id, name, slug) values ('c0f13000-0000-4000-8000-0000000000d1', a, 'Reparto K13', 'prueba-k13-p');
end $$;
-- 2 · (sigue) Una recibida con su asiento propuesto (para la 0950).
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_y uuid;
begin
  insert into public.supplier (id, account_id, name, tax_id, country_code, vat_regime) values
    ('c0f13000-0000-4000-8000-0000000000c1', a, 'Proveedor de Prueba K13, S.L.', 'B00013000', 'ES', 'general');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
                                       tax_base_total, tax_total, grand_total, needs_review, created_by_name, created_at)
  values ('c0f13000-0000-4000-8000-0000000000f1', a, emp, 'c0f13000-0000-4000-8000-0000000000c1', 'invoice', 'K13R-PRORRATA', date '2026-11-05',
          'en_revision', 'manual', 100, 21, 121, true, 'prueba K13r', timestamptz '2026-11-05 10:00+01');
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-05' between starts_on and ends_on;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id, status, confidence, reason)
  values (a, emp, v_y, 2, '2026-11-05', 'K13R-PRORRATA', 'supplier_invoice', 'c0f13000-0000-4000-8000-0000000000f1', 'propuesto', 'probable', 'Prueba K13r');
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 2 · (sigue) La lectura le pone el propuesto a lo nuevo.
do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_sig text; v text;
begin
  select lpad((max(codigo::int) filter (where id <> 'c0f13000-0000-4000-8000-0000000000a1') + 1)::text, 3, '0') into v_sig
    from public.conta_codigos_cortos(a) where tabla = 'locations';
  select codigo into v from public.conta_codigos_cortos(a) where id = 'c0f13000-0000-4000-8000-0000000000a1';
  if v is distinct from v_sig then raise exception 'PRUEBA K13r · 2: el local nuevo sale con «%» y era «%»', v, v_sig; end if;
  select codigo into v from public.conta_codigos_cortos(a) where id = 'c0f13000-0000-4000-8000-0000000000b1';
  if v is distinct from 'NAN' then raise exception 'PRUEBA K13r · 2: la marca «Ñandú Cocina K13» sale con «%» y era NAN', v; end if;
  select codigo into v from public.conta_codigos_cortos(a) where id = 'c0f13000-0000-4000-8000-0000000000b2';
  if v is distinct from 'NA2' then raise exception 'PRUEBA K13r · 2: la marca «Nanas K13» (NAN ya está) sale con «%» y era NA2', v; end if;
  select codigo into v from public.conta_codigos_cortos(a) where id = 'c0f13000-0000-4000-8000-0000000000d1';
  if v is distinct from 'REP' then raise exception 'PRUEBA K13r · 2: la plataforma «Reparto K13» sale con «%» y era REP', v; end if;
  begin
    perform public.conta_codigos_cortos('c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA K13r · 2: se han leído los códigos de otra cuenta';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PRUEBA K13r · 2: alta y lectura: local %, marcas NAN y NA2, plataforma REP; los de otra cuenta, no.', v_sig;
end $$;

-- 3 · A mano.
do $$
declare r jsonb;
begin
  r := public.conta_codigo_corto_poner('brand', 'c0f13000-0000-4000-8000-0000000000b2', ' zz9 ');
  if r ->> 'codigo' is distinct from 'ZZ9' or r ->> 'origen' is distinct from 'a_mano' then raise exception 'PRUEBA K13r · 3: a mano devuelve %', r; end if;
  if (select origen from public.conta_codigo_corto where entity_id = 'c0f13000-0000-4000-8000-0000000000b2') is distinct from 'a_mano' then
    raise exception 'PRUEBA K13r · 3: el código puesto a mano no queda «a_mano»';
  end if;
  begin
    perform public.conta_codigo_corto_poner('brand', 'c0f13000-0000-4000-8000-0000000000b2', 'NAN');
    raise exception 'PRUEBA K13r · 3: un código repetido en la cuenta se ha guardado';
  exception when unique_violation then raise notice 'PRUEBA K13r · 3: repetido → %', sqlerrm;
  end;
  if (select code from public.conta_codigo_corto where entity_id = 'c0f13000-0000-4000-8000-0000000000b2') is distinct from 'ZZ9' then
    raise exception 'PRUEBA K13r · 3: el repetido rechazado se ha llevado el ZZ9';
  end if;
  begin
    perform public.conta_codigo_corto_poner('brand', 'c0f13000-0000-4000-8000-0000000000b2', 'CON ESPACIO');
    raise exception 'PRUEBA K13r · 3: un código con espacio se ha guardado';
  exception when invalid_parameter_value then raise notice 'PRUEBA K13r · 3: raro → %', sqlerrm;
  end;
  begin
    perform public.conta_codigo_corto_poner('locations', 'c01a0000-0000-4000-8000-0000000000a2', '999');
    raise exception 'PRUEBA K13r · 3: un local de otra cuenta se ha cambiado';
  exception when insufficient_privilege then raise notice 'PRUEBA K13r · 3: de otra cuenta → %', sqlerrm;
  end;
  r := public.conta_codigo_corto_poner('sales_channel', 'c0f13000-0000-4000-8000-0000000000d1', 'R1');
  r := public.conta_codigo_corto_poner('sales_channel', 'c0f13000-0000-4000-8000-0000000000d1', '');
  if r ->> 'codigo' is distinct from 'REP' or r ->> 'origen' is distinct from 'propuesto' then raise exception 'PRUEBA K13r · 3: vacío no vuelve al propuesto (%)', r; end if;
  raise notice 'PRUEBA K13r · 3: a mano ZZ9 («a_mano»); vacío vuelve al propuesto: %', r ->> 'texto';
end $$;

-- 4 · La plataforma como eje: encenderla (como Definiciones › Analítica) se admite; un eje raro, no.
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  insert into public.conta_eje_analitico (account_id, company_id, eje, activo, nombre, nombre_plural, posicion)
  values ('c0e20000-0000-4000-8000-0000000000e0', emp, 'plataforma', true, 'Plataforma', 'Plataformas', 3)
  on conflict (company_id, eje) do update set activo = true;
  if not exists (select 1 from public.conta_eje_analitico where company_id = emp and eje = 'plataforma' and activo) then
    raise exception 'PRUEBA K13r · 4: la plataforma no se ha encendido';
  end if;
  begin
    insert into public.conta_eje_analitico (account_id, company_id, eje, activo, nombre, posicion)
    values ('c0e20000-0000-4000-8000-0000000000e0', emp, 'proyecto', true, 'Proyecto', 4);
    raise exception 'PRUEBA K13r · 4: un eje raro se ha admitido';
  exception when check_violation then raise notice 'PRUEBA K13r · 4: eje raro → %', sqlerrm;
  end;
  raise notice 'PRUEBA K13r · 4: la plataforma se enciende en la empresa; un eje raro, no.';
end $$;

-- 5 · La prorrata de la empresa.
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_empresa_prorrata(emp, 80);
  if (select vat_prorrata_pct from public.company where id = emp) is distinct from 80 then raise exception 'PRUEBA K13r · 5: el 80 %% no se ha guardado (%)', r; end if;
  raise notice 'PRUEBA K13r · 5: 80 → %', r ->> 'texto';
  r := public.conta_empresa_prorrata(emp, 100);
  if (select vat_prorrata_pct from public.company where id = emp) is not null then raise exception 'PRUEBA K13r · 5: el 100 %% no queda sin prorrata'; end if;
  r := public.conta_empresa_prorrata(emp, null);
  if r ->> 'texto' not like 'No había nada%' then raise exception 'PRUEBA K13r · 5: vacío sobre vacío ha guardado algo (%)', r; end if;
  begin
    perform public.conta_empresa_prorrata(emp, 120);
    raise exception 'PRUEBA K13r · 5: 120 %% se ha guardado';
  exception when invalid_parameter_value then raise notice 'PRUEBA K13r · 5: 120 → %', sqlerrm;
  end;
  begin
    perform public.conta_empresa_prorrata((select id from public.company where account_id = 'c01a0000-0000-4000-8000-00000000000a' limit 1), 50);
    raise exception 'PRUEBA K13r · 5: la prorrata de otra cuenta se ha cambiado';
  exception when insufficient_privilege then raise notice 'PRUEBA K13r · 5: otra cuenta → %', sqlerrm;
  end;
  r := public.conta_empresa_prorrata(emp, 80);
end $$;

-- 6 · La casilla de la recibida.
do $$
declare f constant uuid := 'c0f13000-0000-4000-8000-0000000000f1'; r jsonb; n int;
begin
  r := public.conta_recibida_prorrata(f, true, 'Prueba K13r');
  if (select vat_prorrata from public.supplier_invoice where id = f) is not true then raise exception 'PRUEBA K13r · 6: la casilla no se ha marcado (%)', r; end if;
  if (r ->> 'asiento_quitado')::boolean is not true or exists (select 1 from public.journal_entry e where e.source_id = f and e.status = 'propuesto') then
    raise exception 'PRUEBA K13r · 6: el asiento propuesto no se ha quitado (%)', r;
  end if;
  if r ->> 'texto' not like '%80 %%%' then raise exception 'PRUEBA K13r · 6: no dice el %% de la empresa (%)', r ->> 'texto'; end if;
  select count(*) into n from public.supplier_invoice_change c, jsonb_array_elements(c.cambios) x where c.supplier_invoice_id = f and x ->> 'campo' = 'prorrata';
  if n <> 1 then raise exception 'PRUEBA K13r · 6: % filas de rastro, y era 1', n; end if;
  raise notice 'PRUEBA K13r · 6: marcada → %', r ->> 'texto';
  r := public.conta_recibida_prorrata(f, true, 'Prueba K13r');
  if (r ->> 'guardado')::boolean then raise exception 'PRUEBA K13r · 6: marcarla otra vez ha guardado algo (%)', r; end if;
  r := public.conta_recibida_prorrata(f, false, 'Prueba K13r');
  if (select vat_prorrata from public.supplier_invoice where id = f) is not null then raise exception 'PRUEBA K13r · 6: desmarcada no queda vacía'; end if;
  raise notice 'PRUEBA K13r · 6: desmarcada → %', r ->> 'texto';
end $$;
reset role;
update public.supplier_invoice set status = 'anulada' where id = 'c0f13000-0000-4000-8000-0000000000f1';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.conta_recibida_prorrata('c0f13000-0000-4000-8000-0000000000f1', true, 'Prueba K13r');
  raise exception 'PRUEBA K13r · 6: una recibida anulada se ha cambiado';
exception when invalid_parameter_value then raise notice 'PRUEBA K13r · 6: anulada → %', sqlerrm;
end $$;
reset role;

-- 7 · Las vueltas atrás, sobre los mismos datos (con códigos a mano, la plataforma encendida y la prorrata puesta).
update public.supplier_invoice set status = 'en_revision', vat_prorrata = true where id = 'c0f13000-0000-4000-8000-0000000000f1';
-- Los disparadores diferidos de lo escrito arriba, ya: con eventos pendientes no se puede quitar una columna (solo en la prueba).
set constraints all immediate;
\i supabase/vuelta-atras/20261205T0950_k13r_prorrata.down.sql
\i supabase/vuelta-atras/20261205T0940_k13r_eje_plataforma.down.sql
\i supabase/vuelta-atras/20261205T0930_k13r_codigo_corto.down.sql
do $$
declare n int;
begin
  if to_regclass('public.conta_codigo_corto') is not null or to_regprocedure('public.conta_codigos_cortos(uuid)') is not null
     or to_regprocedure('public.conta_empresa_prorrata(uuid,numeric)') is not null or to_regprocedure('public.conta_recibida_prorrata(uuid,boolean,text)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and column_name in ('vat_prorrata', 'vat_prorrata_pct')) then
    raise exception 'PRUEBA K13r · 7: después de la vuelta atrás queda alguna tabla, columna o función nueva';
  end if;
  begin
    insert into public.conta_eje_analitico (account_id, company_id, eje, activo, nombre, posicion)
    values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', 'plataforma', true, 'Plataforma', 3);
    raise exception 'PRUEBA K13r · 7: después de la vuelta atrás se admite la plataforma';
  exception when check_violation then null;
  end;
  select count(*) into n from (select * from _k13r_ejes except select company_id, eje, activo from public.conta_eje_analitico) x;
  if n <> 0 then raise exception 'PRUEBA K13r · 7: la vuelta atrás ha movido % ejes que ya estaban', n; end if;
  select count(*) into n from (select * from _k13r_antes except (select 'l', id, name from public.locations union all select 'b', id, name from public.brand union all select 'c', id, name from public.sales_channel)) x;
  if n <> 0 then raise exception 'PRUEBA K13r · 7: se han movido % locales, marcas o plataformas que ya estaban', n; end if;
  raise notice 'PRUEBA K13r · 7: vueltas atrás: sin lo nuevo; los ejes, los locales, las marcas y las plataformas de antes, como estaban.';
end $$;

rollback;
