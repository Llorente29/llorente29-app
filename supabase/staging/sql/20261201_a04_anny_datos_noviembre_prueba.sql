-- supabase/staging/sql/20261201_a04_anny_datos_noviembre_prueba.sql
--
-- SOLO STAGING. Prueba del A04 (20261201T2250_a04_anny_datos_noviembre) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de la autónoma: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
-- nombres «Ficha A04 n», NIF de prueba «T0000xxxx» y sin un dato de nadie. Lo que la migración nombra por su id (las 16
-- fichas, los 16 clientes de GoCardless y los dos traspasos del 05/11) se crea con esos ids, para que corra entera.
--   · 268 fichas con fila en «Clientes y cuotas» y sin código, cada una con el NIF de un cliente de su Cegid (10 de ellas,
--     fichas de los enlaces); 1 ficha más con un NIF que no está en su Cegid (no casa).
--   · 6 fichas de los enlaces sin fila (BUBBLEDETAIL entre ellas) y 1 ficha de «otra persona» con el cliente de GoCardless de
--     BUBBLEDETAIL (como en producción hoy). Un enlace «propuesto» (para ver que la vuelta atrás lo devuelve).
--   · Los dos traspasos del 05/11 en el banco.
-- Los caminos: 1 la migración (268 códigos por NIF, 2 decisiones y 16 enlaces); 2 lo que deja; 3 la vuelta atrás lo deja
-- todo como estaba (las mismas huellas de antes).
-- La ejecuta antes-de-subir (regla 8) y la prueba de staging de la rama.
-- sin usuario: son datos que aplica el workflow de producción (la 2250) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A04: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A04 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  if to_regclass('public.conta_respaldo_a04_codigos') is not null or to_regclass('public.conta_respaldo_a04_enlaces') is not null then
    raise exception 'PRUEBA A04 · 0: la 2250 ya está aplicada en esta base.';
  end if;
end $$;
set local statement_timeout = '300s';
create temp table _a04 (k text primary key, v text) on commit drop;

-- Preparar (como postgres, sin disparadores ni claves ajenas: los movimientos del banco no hacen falta) ------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_r record; v_i int := 0; v_p uuid;
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba A04', 'Autónoma A04', '00000000T');
  -- Las 16 fichas de los enlaces, con sus ids; «con» = tiene fila en «Clientes y cuotas» (las 10 que casan por NIF).
  for v_r in select * from (values
      ('CU001FMV0GDDYS',               '59b3766b-c3fb-4c35-b434-ae9dd6903603'::uuid,  779, false),
      ('CU01M4DJ2E15JSW25MGKK589JYXX', '1e6a3ead-2c36-4b91-ba89-e818162746fc'::uuid, 1476, false),
      ('CU000KEN8Y06DA',               '89d807d1-47ce-4563-89f3-87639e8508cc'::uuid,  196, true),
      ('CU000K9PESGBCH',               'e7d360df-da20-43d5-81c0-c5acd5b38de0'::uuid,   14, true),
      ('CU0019SDF203Y4',               'e9abf765-0618-412d-95f6-eb255495c731'::uuid,  735, true),
      ('CU01MAPHSWB9D0BZXGKR0K8WQWEW', 'f8938378-aad9-4ba8-8806-583ab50fb640'::uuid, 1516, false),
      ('CU001Q6S7ZNNEG',               '95839b75-b8b4-4e22-b4b3-1e066d626872'::uuid,  847, true),
      ('CU0018Q2RC9NCA',               '164e07ad-2c82-4553-92f9-7f09dac9f925'::uuid,  335, false),
      ('CU01MB5JFYQ6A5E5DQV8S447BSYS', '3abb2fce-c523-4df5-85ea-b696b0ead0d6'::uuid, 1523, true),
      ('CU01MB6XN13PE7FR946APKCXHPAH', '97dd2b66-265c-4151-bf52-dd95a0ef39de'::uuid, 1492, true),
      ('CU00135BNCCHP3',               'b77262ec-c913-4046-8f23-0827b75179c3'::uuid,  644, true),
      ('CU01MAPESQ3HRVWCFY72FYPHKJDX', '4f38c8eb-113c-4093-aacf-ca24e4a45870'::uuid, 1510, false),
      ('CU002N2QJC1PDW',               '903df475-78f2-4cc5-b7b0-407064886546'::uuid,  108, true),
      ('CU001NMAFSPWN6',               '61a5152c-224c-41e5-931e-b6583a734dcf'::uuid,  739, false),
      ('CU005A81WVPZQ4',               '57a6d000-01c5-48bf-814b-1793d15dbb66'::uuid, 1299, true),
      ('CU01KXMW565V04',               '2d67aea8-50d1-49e4-a3e2-6ef4790314f5'::uuid, 1460, true)) x(gc, party, codigo, con)
  loop
    v_i := v_i + 1;
    insert into public.party (id, account_id, name, tax_id) values (v_r.party, v_acc, 'Ficha A04 ' || v_i, 'T' || lpad(v_r.codigo::text, 8, '0'));
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, v_r.codigo, 'Cliente A04 ' || v_i, 'T' || lpad(v_r.codigo::text, 8, '0'));
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre) values (v_e, v_r.gc, v_acc, 'Cliente GoCardless A04 ' || v_i);
    if v_r.con then
      insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por) values (v_e, v_r.party, v_acc, 'gocardless', v_r.gc, 'correo');
    end if;
  end loop;
  -- 258 fichas más que casan por NIF (10 + 258 = 268) y una que no casa.
  for v_i in 1..258 loop
    v_p := gen_random_uuid();
    insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Ficha A04 otra ' || v_i, 'T9' || lpad(v_i::text, 7, '0'));
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 20000 + v_i, 'Cliente A04 otro ' || v_i, 'T9' || lpad(v_i::text, 7, '0'));
    insert into public.conta_cobro_cliente (company_id, party_id, account_id) values (v_e, v_p, v_acc);
  end loop;
  v_p := gen_random_uuid();
  insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Ficha A04 sin Cegid', 'T80000000');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id) values (v_e, v_p, v_acc);
  -- La ficha de «otra persona» con el cliente de GoCardless de BUBBLEDETAIL, y su enlace atado a ella (como hoy).
  v_p := gen_random_uuid();
  insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Ficha A04 persona', 'T70000000');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por) values (v_e, v_p, v_acc, 'gocardless', 'CU001NMAFSPWN6', 'correo');
  update public.conta_gc_cliente set party_id = v_p, casado_por = 'correo' where company_id = v_e and gc_id = 'CU001NMAFSPWN6';
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (v_e, 'CU001NMAFSPWN6', v_acc, v_p, 'correo', 'atado');
  insert into _a04 values ('persona', v_p::text);
  -- Un enlace «propuesto», sin ficha.
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, por, estado, porque) values (v_e, 'CU001FMV0GDDYS', v_acc, 'persona', 'propuesto', 'Pendiente de revisar (prueba A04).');
  -- Los dos traspasos del 05/11.
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor)
  values ('8f48d931-36dd-4c2f-a889-38c598a687ce', v_acc, v_e, date '2026-11-05', 2600.00, 'traspaso', 'sin_cliente', 'Prueba A04', date '2026-11-01', 'prueba'),
         ('a742195e-f585-40c6-b049-1d0fb37b9334', v_acc, v_e, date '2026-11-05', 1000.00, 'traspaso', 'sin_cliente', 'Prueba A04', date '2026-11-01', 'prueba');
end $$;
set local session_replication_role = origin;

-- La huella de antes: «Clientes y cuotas», los clientes de GoCardless, los enlaces, las decisiones y el historial de atados.
create or replace function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select string_agg(c.party_id || '|' || coalesce(c.codigo_cliente::text, '') || '|' || coalesce(c.gc_cliente_id, '') || '|' || coalesce(c.gc_casado_por, '') || '|' || coalesce(c.forma_cobro, ''), ';' order by c.party_id)
                         from public.conta_cobro_cliente c where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'), '')
           || '#' || coalesce((select string_agg(g.gc_id || '|' || coalesce(g.party_id::text, '') || '|' || coalesce(g.casado_por, ''), ';' order by g.gc_id)
                         from public.conta_gc_cliente g where g.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'), '')
           || '#' || coalesce((select string_agg(e.gc_cliente_id || '|' || coalesce(e.party_id::text, '') || '|' || e.estado || '|' || e.por || '|' || coalesce(e.porque, ''), ';' order by e.gc_cliente_id)
                         from public.conta_gc_enlace e where e.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'), '')
           || '#' || (select count(*) from public.conta_banco_decision where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
           || '#' || (select count(*) from public.conta_cegid_atado where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'))
$$;
insert into _a04 select 'antes', pg_temp.huella();

-- 1 · La migración -------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261201T2250_a04_anny_datos_noviembre.sql

-- 2 · Lo que deja ----------------------------------------------------------------------------------------------------------------
do $$
declare v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644'; n int; m int; x int;
begin
  select count(*) into n from public.conta_cobro_cliente where company_id = v_e and codigo_cliente is not null;
  if n <> 274 then raise exception 'PRUEBA A04 · 2: tendría que haber 274 fichas con código (268 por NIF + 6 de los enlaces sin fila) y hay %.', n; end if;
  select count(*) into n from public.conta_gc_enlace e join public.conta_cobro_cliente c on c.company_id = e.company_id and c.party_id = e.party_id and c.gc_cliente_id = e.gc_cliente_id
   join public.conta_gc_cliente g on g.company_id = e.company_id and g.gc_id = e.gc_cliente_id and g.party_id = e.party_id and g.casado_por = 'persona'
   where e.company_id = v_e and e.estado = 'atado' and e.por = 'persona' and e.quien_name = 'Julio (01/12, A04)' and c.codigo_cliente is not null;
  if n <> 16 then raise exception 'PRUEBA A04 · 2: los 16 enlaces (cliente de GoCardless, ficha y enlace atado, con su código) no están: %.', n; end if;
  select codigo_cliente into x from public.conta_cobro_cliente where company_id = v_e and party_id = '61a5152c-224c-41e5-931e-b6583a734dcf';
  select count(*) into m from public.conta_cobro_cliente where company_id = v_e and gc_cliente_id = 'CU001NMAFSPWN6';
  if x is distinct from 739 or m <> 1 then
    raise exception 'PRUEBA A04 · 2: BUBBLEDETAIL tendría que ir solo a su ficha, con el 739 (código %, fichas con ese cliente %).', x, m;
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = (select v from _a04 where k = 'persona')::uuid and gc_cliente_id is not null) then
    raise exception 'PRUEBA A04 · 2: la ficha de la persona sigue con el cliente de GoCardless de BUBBLEDETAIL.';
  end if;
  select count(*) into n from public.conta_banco_decision where company_id = v_e and decision = 'no_es_cobro';
  select count(*) into m from public.conta_cegid_atado where company_id = v_e and quien = 'Julio (01/12, A04)';
  if n <> 2 or m <> 6 then raise exception 'PRUEBA A04 · 2: 2 decisiones «no es un cobro» (hay %) y 6 atados nuevos en el historial (hay %).', n, m; end if;
  raise notice 'PRUEBA A04 · 2: 274 fichas con código, 16 enlaces atados con su código, BUBBLEDETAIL en su ficha, 2 traspasos fuera y 6 atados en el historial.';
end $$;

-- 3 · La vuelta atrás ------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261201T2250_a04_anny_datos_noviembre.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_a04_codigos') is not null or to_regclass('public.conta_respaldo_a04_enlaces') is not null then
    raise exception 'PRUEBA A04 · 3: la vuelta atrás tiene que quitar las dos tablas de respaldo.';
  end if;
  if pg_temp.huella() <> (select v from _a04 where k = 'antes') then
    raise exception 'PRUEBA A04 · 3: la vuelta atrás no lo deja como estaba (huella % y antes %).', pg_temp.huella(), (select v from _a04 where k = 'antes');
  end if;
  raise notice 'PRUEBA A04 · 3: vuelta atrás: todo como antes (la misma huella), sin las tablas de respaldo.';
end $$;

rollback;
