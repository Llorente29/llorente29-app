-- supabase/staging/sql/20261210_r02_renta_tablas_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la R02 (20261210T2150_r02_renta_tablas), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK.
-- Nombra lo nuevo: public.conta_renta_parametro, public.conta_renta_casilla, public.conta_renta_declaracion,
-- public.conta_renta_persona, public.conta_renta_dato, public.conta_renta_dato_cambio, public.conta_renta_inmueble,
-- public.conta_renta_valor_operacion, public.conta_renta_arrastre, public.conta_renta_calculo,
-- public.conta_renta_caso_prueba.
--
-- En la cuenta A de la semilla C01, con a7 (trabajador), y la cuenta B (b1) como extraña. Datos inventados (T11).
-- Por sus CAMINOS:
--   1. a7 crea una declaración, su declarante, un dato y un cálculo.
--   2. El dato deja su historial al crearse, al cambiar y al borrarse; el historial no se cambia.
--   3. El cálculo no se cambia ni se borra.
--   4. B no ve nada de A ni puede escribir en A.
--   5. Los catálogos globales se leen y no se escriben con sesión.
--   6. La vuelta atrás quita lo nuevo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R02: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_renta_declaracion') is null then raise exception 'PRUEBA R02 · 0: falta la 2150 delante.'; end if;
  if not exists (select 1 from public.user_profiles where user_id = 'c01a0000-0000-4000-8000-0000000000a7' and account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA R02 · 0: falta la cuenta A con sus usuarios (seed C01).';
  end if;
end $$;

insert into public.conta_renta_parametro (ejercicio, ambito, clave, valor, cita)
values (2025, 'ESTATAL', 'minimoContribuyente', '555000', 'Art. 57 Ley 35/2006');

create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

-- 1 · a7 crea una declaración con su declarante, un dato y un cálculo.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
with d as (
  insert into public.conta_renta_declaracion (account_id, ejercicio) values ('c01a0000-0000-4000-8000-00000000000a', 2025) returning id
) insert into _p select 'decl', id from d;
with p as (
  insert into public.conta_renta_persona (account_id, declaracion_id, papel, fecha_nacimiento)
  select 'c01a0000-0000-4000-8000-00000000000a', id, 'declarante', date '1985-01-01' from _p where clave = 'decl' returning id
) insert into _p select 'persona', id from p;
with x as (
  insert into public.conta_renta_dato (account_id, declaracion_id, persona_id, fuente, casilla, importe_cents, origen)
  select 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'decl'), id, 'trabajo', '0003', 1600000, 'manual'
    from _p where clave = 'persona' returning id
) insert into _p select 'dato', id from x;
insert into public.conta_renta_calculo (account_id, declaracion_id, modalidad, version_motor, huella_parametros, casillas)
select 'c01a0000-0000-4000-8000-00000000000a', id, 'individual', '1a', 'prueba', '{"0003": 1600000}' from _p where clave = 'decl';

-- 2 · El historial del dato.
update public.conta_renta_dato set importe_cents = 1700000 where id = (select id from _p where clave = 'dato');
do $$
declare n int;
begin
  select count(*) into n from public.conta_renta_dato_cambio where dato_id = (select id from _p where clave = 'dato');
  if n <> 2 then raise exception 'PRUEBA R02 · 2: el dato tiene % cambios en su historial (se esperaban 2).', n; end if;
  begin
    update public.conta_renta_dato_cambio set antes = null where dato_id = (select id from _p where clave = 'dato');
    raise exception 'PRUEBA R02 · 2: se ha podido cambiar el historial.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 3 · El cálculo no se cambia ni se borra.
do $$ begin
  begin
    update public.conta_renta_calculo set version_motor = 'x' where declaracion_id = (select id from _p where clave = 'decl');
    raise exception 'PRUEBA R02 · 3: se ha podido cambiar un cálculo.';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.conta_renta_calculo where declaracion_id = (select id from _p where clave = 'decl');
    raise exception 'PRUEBA R02 · 3: se ha podido borrar un cálculo.';
  exception when insufficient_privilege then null;
  end;
end $$;

delete from public.conta_renta_dato where id = (select id from _p where clave = 'dato');
do $$
declare n int;
begin
  select count(*) into n from public.conta_renta_dato_cambio where dato_id = (select id from _p where clave = 'dato') and despues is null;
  if n <> 1 then raise exception 'PRUEBA R02 · 2: borrar el dato no ha dejado su rastro (%).', n; end if;
end $$;

-- 4 · B no ve nada de A ni escribe en A.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare n int;
begin
  select (select count(*) from public.conta_renta_declaracion) + (select count(*) from public.conta_renta_persona)
       + (select count(*) from public.conta_renta_calculo) + (select count(*) from public.conta_renta_dato_cambio) into n;
  if n <> 0 then raise exception 'PRUEBA R02 · 4: B ve % filas de A.', n; end if;
  begin
    insert into public.conta_renta_declaracion (account_id, ejercicio) values ('c01a0000-0000-4000-8000-00000000000a', 2025);
    raise exception 'PRUEBA R02 · 4: B ha podido escribir en A.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5 · Los catálogos: se leen, no se escriben con sesión.
do $$
declare n int;
begin
  select count(*) into n from public.conta_renta_parametro where ejercicio = 2025;
  if n < 1 then raise exception 'PRUEBA R02 · 5: no se leen los parámetros.'; end if;
  begin
    insert into public.conta_renta_parametro (ejercicio, ambito, clave, valor, cita) values (2025, 'ESTATAL', 'x', '1', 'xxx');
    raise exception 'PRUEBA R02 · 5: se ha podido escribir un parámetro con sesión.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 6 · La vuelta atrás.
reset role;
select set_config('request.jwt.claims', '', true);
\i supabase/vuelta-atras/20261210T2150_r02_renta_tablas.down.sql
do $$ begin
  if to_regclass('public.conta_renta_declaracion') is not null or to_regclass('public.conta_renta_dato_cambio') is not null then
    raise exception 'PRUEBA R02 · 6: la vuelta atrás no quita las tablas.';
  end if;
end $$;

rollback;
