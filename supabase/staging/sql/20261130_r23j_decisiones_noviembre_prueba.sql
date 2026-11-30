-- supabase/staging/sql/20261130_r23j_decisiones_noviembre_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261130T1910 (R23j · las decisiones de QBO del 30/11), con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. La 1910 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta
-- y la empresa con esos ids y, en ellas, fichas, clientes de Cegid, clientes de GoCardless, enlaces y mandatos INVENTADOS
-- (T11: nombres y NIF de prueba), con los ids y los códigos que nombra la 1910, como estaban en producción el 30/11.
--
--   1. Sin la empresa de QBO, la 1910 no hace nada.
--   2. La guarda: con un NIF de Cegid distinto del de la ficha, PARA sin tocar nada.
--   3. La 1910: los 5 códigos en su ficha (con su apunte en conta_cegid_atado); los 5 clientes de GoCardless en la ficha que
--      se factura, por una persona, con su decisión, su enlace, los dos enlaces de antes y sus mandatos; la ficha de antes
--      con el otro cliente de GoCardless que le pondría la noche (614 y 750) o con ninguno; las líneas mandadas, igual.
--   4. Otra vez: PARA (ya lo ha decidido una persona) sin tocar nada.
--   5. La vuelta atrás: todo EXACTAMENTE como en el paso 0, fila a fila y con sus fechas.
--
-- sin usuario: la 1910 es un cambio de datos que se aplica una vez, como la tanda (no crea ninguna función que llame un
-- usuario); «Atar al N» y «Es esta» como usuario los prueban las del Q10 y el G06.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23j: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as
select (select count(*) from public.conta_cobro_cliente) cc, (select count(*) from public.conta_gc_enlace) en, (select count(*) from public.conta_cegid_atado) at;
\i supabase/migrations/20261130T1910_r23j_decisiones_qbo_noviembre.sql
do $$ begin
  if (select cc from _cuenta1) <> (select count(*) from public.conta_cobro_cliente) or (select en from _cuenta1) <> (select count(*) from public.conta_gc_enlace)
     or (select at from _cuenta1) <> (select count(*) from public.conta_cegid_atado) then
    raise exception 'R23j · 1: la 1910 ha escrito algo sin la empresa de QBO.';
  end if;
  raise notice 'R23j · 1: sin la empresa de QBO, la 1910 no hace nada. OK';
end $$;

-- 0 · Como en producción el 30/11, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  r record; v_i int := 0;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba R23j', 'prueba-r23j-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name) values (v_e, v_acc, 'Empresa de prueba R23j');
  -- Las fichas: código (o ninguno), NIF inventado.
  for r in select * from (values
      ('b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79'::uuid,  439, 'X0000439A'), ('1e19ccb2-549b-40b2-9660-77f1eb9973ea'::uuid,  750, 'X0000750A'),
      ('66b5622b-21b1-42f4-bcec-6576dc061253'::uuid,  905, 'X0000905A'), ('b9bd9b9c-2682-4486-84f0-de1561f0a512'::uuid,  614, 'X0000614A'),
      ('814ff88d-5a6c-41e0-b8ef-0a98a20694c8'::uuid, 1265, 'B00001265'), ('af64d64b-5380-4af6-91b4-a3bab0b6fcdc'::uuid,  780, 'B00000780'),
      ('67551484-bac4-4c61-8daa-a40b075cadd2'::uuid,  749, 'B00000749'), ('3a603a26-8a7e-4996-81c6-295ad2079012'::uuid,  800, 'B00000800'),
      ('74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid,  821, 'X0000821A'), ('a9f70f1c-e22a-408c-90b0-c2e3cac78563'::uuid,  826, 'X0000826A'),
      ('f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid,  508, '00000508A')) x(party, codigo, nif) loop
    v_i := v_i + 1;
    insert into public.party (id, account_id, name, tax_id) values (r.party, v_acc, 'Ficha de prueba ' || v_i, r.nif);
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, r.codigo, 'Cliente de prueba ' || v_i, ' ' || lower(r.nif));
    if r.codigo in (439, 750, 905, 614, 1265, 780) then
      insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro, updated_at, updated_by_name)
      values (v_e, r.party, v_acc, r.codigo, 'gocardless', timestamptz '2026-11-20 10:00:00+00', 'GoCardless');
    end if;
  end loop;
  -- Los clientes de GoCardless, como el 30/11: los 5 que se mueven, y los otros de 614, 750 y 780.
  for r in select * from (values
      ('CU01KK31D04CM3', null::uuid, null::text, 1, 4, 'b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79'::uuid, 'propuesto'),
      ('CU01KJX7F3K6Z3', '1e19ccb2-549b-40b2-9660-77f1eb9973ea', 'correo', 1, 3, '1e19ccb2-549b-40b2-9660-77f1eb9973ea', 'atado'),
      ('CU01KVQ6HBY1T8', null, null, 1, 5, '66b5622b-21b1-42f4-bcec-6576dc061253', 'propuesto'),
      ('CU01M47QWWDSM1JK2S0BM7MQRJWC', 'b9bd9b9c-2682-4486-84f0-de1561f0a512', 'correo', 1, 6, 'b9bd9b9c-2682-4486-84f0-de1561f0a512', 'atado'),
      ('CU004F1PF0VZ50', '814ff88d-5a6c-41e0-b8ef-0a98a20694c8', 'correo', 1, 2, '814ff88d-5a6c-41e0-b8ef-0a98a20694c8', 'atado'),
      ('CU0057K4R2N019', 'b9bd9b9c-2682-4486-84f0-de1561f0a512', 'correo', 0, 0, null, null),
      ('CU01KJQM0F1A43', '1e19ccb2-549b-40b2-9660-77f1eb9973ea', 'correo', 0, 0, null, null),
      ('CU01KFPJDDC3JM', '1e19ccb2-549b-40b2-9660-77f1eb9973ea', 'correo', 0, 0, null, null),
      ('CU01KNCBRSRA49', 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc', 'correo', 0, 0, null, null)) x(gc, party, por, vivos, subs, ficha_cc, enlace) loop
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id, casado_por, mandatos_vivos, suscripciones_activas)
    values (v_e, r.gc, v_acc, 'PERSONA DE PRUEBA', 'prueba@ejemplo.test', r.party, r.por, r.vivos, r.subs);
    if r.ficha_cc is not null then
      update public.conta_cobro_cliente set gc_cliente_id = r.gc, gc_casado_por = 'correo' where company_id = v_e and party_id = r.ficha_cc;
      insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, referencia, cuenta_final, banco)
      values (v_e, 'MD' || r.gc, v_acc, r.gc, 'active', 'PRUEBA-' || r.gc, '00', 'Banco Ejemplo');
      insert into public.conta_mandato (account_id, company_id, party_id, ref, status, origen, gc_mandato_id, created_by_name)
      values (v_acc, v_e, r.ficha_cc, 'PRUEBA-' || r.gc, 'firmado', 'gocardless', 'MD' || r.gc, 'GoCardless');
      insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, updated_at)
      values (v_e, r.gc, v_acc, r.party, 'correo', r.enlace, '{}', null, timestamptz '2026-11-29 03:00:00+00');
    end if;
  end loop;
  update public.conta_cobro_cliente set gc_cliente_id = 'CU01KNCBRSRA49', gc_casado_por = 'correo'
   where company_id = v_e and party_id = 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc';
  -- Unas líneas mandadas de noviembre (para ver que no se tocan).
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado)
  values (v_e, v_acc, 'PMPRUEBA1', '2026-11', 439, 1, '00001', '1', 'Línea de prueba', 120, 145.2, 'mandada'),
         (v_e, v_acc, 'PMPRUEBA2', '2026-11', 614, 2, '0008', '1', 'Línea de prueba', 40, 48.4, 'mandada');
  raise notice 'R23j · 0: como en producción el 30/11, con datos inventados';
end $$;

-- La foto de antes: las filas enteras de todo lo que toca la 1910.
create temp table _foto on commit drop as
select 'cc' t, party_id::text k, to_jsonb(c)::text v from public.conta_cobro_cliente c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
union all select 'gc', gc_id, to_jsonb(g)::text from public.conta_gc_cliente g where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
union all select 'en', gc_cliente_id, to_jsonb(e)::text from public.conta_gc_enlace e where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
union all select 'md', id::text, to_jsonb(m)::text from public.conta_mandato m where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
union all select 'dec', id::text, to_jsonb(d)::text from public.conta_gestoria_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
union all select 'at', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';

-- 2 · La guarda: con el NIF de Cegid del 749 distinto del de su ficha, PARA y no toca nada.
update public.conta_cegid_cliente set nif = 'B99999999' where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo = 749;
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T1910_r23j_decisiones_qbo_noviembre.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'R23j · 2: con un NIF distinto, la 1910 para y no toca nada. OK'
\else
do $$ begin raise exception 'R23j · 2: con un NIF distinto, la 1910 no ha parado.'; end $$;
\endif
update public.conta_cegid_cliente set nif = ' b00000749' where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo = 749;

-- 3 · La 1910.
\i supabase/migrations/20261130T1910_r23j_decisiones_qbo_noviembre.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; r record; v_n int;
begin
  -- Los 5 códigos, en su ficha, con su apunte.
  select count(*) into v_n from public.conta_cobro_cliente c join (values
      ('67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749), ('3a603a26-8a7e-4996-81c6-295ad2079012'::uuid, 800), ('74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid, 821),
      ('a9f70f1c-e22a-408c-90b0-c2e3cac78563'::uuid, 826), ('f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid, 508)) x(p, k) on x.p = c.party_id and x.k = c.codigo_cliente
   where c.company_id = v_e;
  if v_n <> 5 then raise exception 'R23j · 3: % de los 5 códigos en su ficha.', v_n; end if;
  if (select count(*) from public.conta_cegid_atado where company_id = v_e and quien = 'QBO vía Julio (30/11)' and como = 'a_mano') <> 5 then raise exception 'R23j · 3: faltan apuntes de «Atar al N».'; end if;
  -- Los 5 casados: el cliente de GoCardless, su ficha, su enlace, su decisión y sus mandatos.
  for r in select * from (values
      ('CU01KK31D04CM3', '67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749, 'b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79'::uuid, null::text),
      ('CU01KJX7F3K6Z3', 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc', 780, '1e19ccb2-549b-40b2-9660-77f1eb9973ea', 'CU01KFPJDDC3JM'),
      ('CU01KVQ6HBY1T8', '3a603a26-8a7e-4996-81c6-295ad2079012', 800, '66b5622b-21b1-42f4-bcec-6576dc061253', null),
      ('CU01M47QWWDSM1JK2S0BM7MQRJWC', '74602ca5-4e01-4013-b736-b4ca0a6ce012', 821, 'b9bd9b9c-2682-4486-84f0-de1561f0a512', 'CU0057K4R2N019'),
      ('CU004F1PF0VZ50', 'f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9', 508, '814ff88d-5a6c-41e0-b8ef-0a98a20694c8', null)) x(gc, nueva, cod, vieja, otro) loop
    if not exists (select 1 from public.conta_gc_cliente where company_id = v_e and gc_id = r.gc and party_id = r.nueva and casado_por = 'persona') then
      raise exception 'R23j · 3: % no está casado con la ficha % por una persona.', r.gc, r.cod; end if;
    if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.nueva and gc_cliente_id = r.gc and gc_casado_por = 'persona' and codigo_cliente = r.cod) then
      raise exception 'R23j · 3: la ficha % no tiene a % con su código.', r.cod, r.gc; end if;
    if not exists (select 1 from public.conta_gc_enlace where company_id = v_e and gc_cliente_id = r.gc and party_id = r.nueva and por = 'persona' and estado = 'atado'
                     and quien_name = 'QBO vía Julio (30/11)' and antes->>'tanda' = '20261130T1910_r23j_decisiones_qbo_noviembre') then
      raise exception 'R23j · 3: el enlace de % no es el de una persona con lo de antes.', r.gc; end if;
    if (select count(*) from public.conta_gestoria_decision where company_id = v_e and gc_cliente_id = r.gc and tipo = 'enlace' and party_id = r.nueva) <> 1 then
      raise exception 'R23j · 3: falta la decisión de %.', r.gc; end if;
    if exists (select 1 from public.conta_mandato where company_id = v_e and gc_mandato_id = 'MD' || r.gc and party_id <> r.nueva) then
      raise exception 'R23j · 3: el mandato de % sigue en la ficha de antes.', r.gc; end if;
    if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.vieja and gc_cliente_id is not distinct from r.otro
                     and gc_casado_por is not distinct from case when r.otro is null then null else 'correo' end) then
      raise exception 'R23j · 3: la ficha de antes de % no se ha quedado con % .', r.gc, coalesce(r.otro, 'ninguno'); end if;
  end loop;
  -- 780 tenía ya su fila: solo cambia su cliente de GoCardless.
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc' and codigo_cliente = 780 and forma_cobro = 'gocardless') then
    raise exception 'R23j · 3: la ficha 780 ha perdido su código o su forma de cobro.'; end if;
  -- Las líneas mandadas, igual.
  if exists (select 1 from public.conta_cegid_incidencia i join _foto f on f.t = 'inc' and f.k = i.id::text where to_jsonb(i)::text <> f.v) then
    raise exception 'R23j · 3: la 1910 ha tocado una línea mandada.'; end if;
  raise notice 'R23j · 3: los 5 códigos y los 5 casados, como dijo QBO; la ficha de antes, con el de la noche o ninguno; las líneas, igual. OK';
end $$;

-- 4 · Otra vez: PARA (ya lo ha decidido una persona).
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T1910_r23j_decisiones_qbo_noviembre.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'R23j · 4: otra vez, la 1910 para (el código ya lo tiene una ficha) y no toca nada. OK'
\else
do $$ begin raise exception 'R23j · 4: la 1910 se ha aplicado dos veces.'; end $$;
\endif

-- 5 · La vuelta atrás: todo EXACTAMENTE como en el paso 0.
\i supabase/vuelta-atras/20261130T1910_r23j_decisiones_qbo_noviembre.down.sql
do $$
declare v_n int;
begin
  with ahora as (
    select 'cc' t, party_id::text k, to_jsonb(c)::text v from public.conta_cobro_cliente c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    union all select 'gc', gc_id, to_jsonb(g)::text from public.conta_gc_cliente g where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    union all select 'en', gc_cliente_id, to_jsonb(e)::text from public.conta_gc_enlace e where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    union all select 'md', id::text, to_jsonb(m)::text from public.conta_mandato m where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    union all select 'dec', id::text, to_jsonb(d)::text from public.conta_gestoria_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    union all select 'at', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
  select count(*) into v_n from (select * from ahora except select * from _foto union all select * from _foto except select * from ahora) d;
  if v_n <> 0 then raise exception 'R23j · 5: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'R23j · 5: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;
