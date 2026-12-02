-- supabase/staging/sql/20261202_a07_enlaces_a_mano_prueba.sql
--
-- SOLO STAGING. Prueba del A07 (20261202T1010_a07_enlaces_a_mano_datos) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de la autónoma: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11): fichas
-- «Ficha A07 n», clientes de GoCardless «CU0A07…» y sin un dato de nadie.
--   · CU0A07UNO: atado a mano a la ficha 1 y, en conta_gc_cliente, en la ficha 2 casada por correo; la ficha 2 también lo tiene en
--     «Clientes y cuotas» (como el 739 y el 18 en producción).
--   · CU0A07DOS: atado a mano a la ficha 3 y, en conta_gc_cliente, sin ficha (NULL).
--   · CU0A07TRES: atado a mano a la ficha 4 y ya bien (no se toca).
--   · CU0A07CUA: casado por correo a la ficha 5, sin enlace a mano (no se toca).
-- Los caminos: 1 la migración; 2 lo que deja; 3 la vuelta atrás lo deja todo como estaba (la misma huella de antes).
-- sin usuario: son datos que aplica el workflow de producción (la 1010) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA A07: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A07 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  if to_regclass('public.conta_respaldo_a07') is not null then raise exception 'PRUEBA A07 · 0: la 1010 ya está aplicada en esta base.'; end if;
end $$;
create temp table _a07 (k text primary key, v text) on commit drop;

set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  p uuid[] := array['a0700000-0000-4000-8000-000000000001', 'a0700000-0000-4000-8000-000000000002', 'a0700000-0000-4000-8000-000000000003',
                    'a0700000-0000-4000-8000-000000000004', 'a0700000-0000-4000-8000-000000000005']::uuid[];
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba A07', 'Autónoma A07', '00000000T');
  for i in 1..5 loop insert into public.party (id, account_id, name) values (p[i], v_acc, 'Ficha A07 ' || i); end loop;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id, casado_por) values
    (v_e, 'CU0A07UNO', v_acc, 'Cliente A07 1', p[2], 'correo'), (v_e, 'CU0A07DOS', v_acc, 'Cliente A07 2', null, null),
    (v_e, 'CU0A07TRES', v_acc, 'Cliente A07 3', p[4], 'persona'), (v_e, 'CU0A07CUA', v_acc, 'Cliente A07 4', p[5], 'correo');
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values
    (v_e, 'CU0A07UNO', v_acc, p[1], 'persona', 'atado'), (v_e, 'CU0A07DOS', v_acc, p[3], 'persona', 'atado'),
    (v_e, 'CU0A07TRES', v_acc, p[4], 'persona', 'atado'), (v_e, 'CU0A07CUA', v_acc, p[5], 'correo', 'atado');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, codigo_cliente) values
    (v_e, p[1], v_acc, 'gocardless', 'CU0A07UNO', 'persona', 739), (v_e, p[2], v_acc, 'gocardless', 'CU0A07UNO', 'correo', 18),
    (v_e, p[3], v_acc, 'gocardless', 'CU0A07DOS', 'persona', 779), (v_e, p[5], v_acc, 'gocardless', 'CU0A07CUA', 'correo', 5);
end $$;
set local session_replication_role = origin;

insert into _a07 select 'antes', md5(
  (select string_agg(gc_id || '=' || coalesce(party_id::text, '-') || '/' || coalesce(casado_por, '-'), ';' order by gc_id) from public.conta_gc_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
  || '|' || (select string_agg(party_id::text || '=' || coalesce(gc_cliente_id, '-') || '/' || coalesce(gc_casado_por, '-'), ';' order by party_id) from public.conta_cobro_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'));

-- 1 · La migración.
\i supabase/migrations/20261202T1010_a07_enlaces_a_mano_datos.sql

-- 2 · Lo que deja.
do $$
declare v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
begin
  if (select party_id from public.conta_gc_cliente where company_id = v_e and gc_id = 'CU0A07UNO') <> 'a0700000-0000-4000-8000-000000000001' then raise exception 'PRUEBA A07 · 2: CU0A07UNO no está en la ficha de su enlace.'; end if;
  if (select party_id from public.conta_gc_cliente where company_id = v_e and gc_id = 'CU0A07DOS') is distinct from 'a0700000-0000-4000-8000-000000000003' then raise exception 'PRUEBA A07 · 2: CU0A07DOS sigue sin ficha.'; end if;
  if (select casado_por from public.conta_gc_cliente where company_id = v_e and gc_id = 'CU0A07UNO') <> 'persona' then raise exception 'PRUEBA A07 · 2: CU0A07UNO no dice «persona».'; end if;
  if (select party_id from public.conta_gc_cliente where company_id = v_e and gc_id = 'CU0A07CUA') <> 'a0700000-0000-4000-8000-000000000005' then raise exception 'PRUEBA A07 · 2: tocó un casado por correo sin enlace a mano.'; end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = 'a0700000-0000-4000-8000-000000000002' and gc_cliente_id is not null) then raise exception 'PRUEBA A07 · 2: la ficha 2 sigue con el cliente atado a otra.'; end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = v_e and party_id = 'a0700000-0000-4000-8000-000000000002') <> 18 then raise exception 'PRUEBA A07 · 2: tocó el código de la ficha 2.'; end if;
  if (select count(*) from public.conta_cobro_cliente where company_id = v_e and gc_cliente_id is not null) <> 3 then raise exception 'PRUEBA A07 · 2: cambió otra fila de «Clientes y cuotas».'; end if;
end $$;

-- 3 · La vuelta atrás lo deja como estaba.
\i supabase/vuelta-atras/20261202T1010_a07_enlaces_a_mano_datos.down.sql
do $$ begin
  if (select v from _a07 where k = 'antes') <> md5(
    (select string_agg(gc_id || '=' || coalesce(party_id::text, '-') || '/' || coalesce(casado_por, '-'), ';' order by gc_id) from public.conta_gc_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
    || '|' || (select string_agg(party_id::text || '=' || coalesce(gc_cliente_id, '-') || '/' || coalesce(gc_casado_por, '-'), ';' order by party_id) from public.conta_cobro_cliente where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')) then
    raise exception 'PRUEBA A07 · 3: la vuelta atrás no lo deja como estaba.';
  end if;
  if to_regclass('public.conta_respaldo_a07') is not null then raise exception 'PRUEBA A07 · 3: la vuelta atrás no quitó el respaldo.'; end if;
  raise notice 'PRUEBA A07: en verde (1 migración, 2 lo que deja, 3 vuelta atrás).';
end $$;
rollback;
