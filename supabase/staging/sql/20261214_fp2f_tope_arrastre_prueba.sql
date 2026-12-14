-- supabase/staging/sql/20261214_fp2f_tope_arrastre_prueba.sql
--
-- SOLO STAGING. Prueba del FP2f (20261214T1720_fp2f_tope_arrastre), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo nuevo:
-- public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text), public.conta_enlace_pago_recibo(uuid,integer)
-- y public._conta_recobro_tope(uuid).
--
-- En la gestoría de la cuenta del núcleo (semilla K02), con un cliente inventado (T11) y tres recibos como los de producción:
-- noviembre devuelto (106,00 €), diciembre con lo suyo y lo de noviembre arrastrado (+2,00 € de recargo) y enero con todo
-- arrastrado (212,00 € + 4,00 €). Por sus CAMINOS:
--   1. El tope del recibo de noviembre es 216,00 €, el de enero también; un recibo de otro cliente no suma.
--   2. El aviso (envio_empezar) por 216,00 € sobre noviembre ya no para por el importe; por 216,01 €, sí, con su frase.
--   3. El enlace del recibo (enlace_pago_recibo) igual: 216,00 € pasa, 216,01 € no.
--   4. Un recibo pagado de después no cuenta.
--   5. La vuelta atrás deja las dos funciones como estaban y quita el tope.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA FP2f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_recobro_tope(uuid)') is null then raise exception 'PRUEBA FP2f · 0: falta la 1720 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA FP2f · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _fp (clave text primary key, v text) on commit drop;
grant select, insert, update on _fp to authenticated, anon, service_role;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid; o uuid; nov uuid; ene uuid; otro uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente FP2f Arrastre', 'B00000570') returning id into s;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente FP2f Otro', 'B00000588') returning id into o;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent) values (a, e, s, '2026-11', 'devuelto', 10600) returning id into nov;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, arrastrado_cent, recargo_cent) values (a, e, s, '2026-12', 'devuelto', 10600, 10600, 200);
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, arrastrado_cent, recargo_cent) values (a, e, s, '2027-01', 'devuelto', 0, 21200, 400) returning id into ene;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, arrastrado_cent, recargo_cent) values (a, e, o, '2027-01', 'devuelto', 50000, 50000, 900) returning id into otro;
  insert into _fp values ('nov', nov::text), ('ene', ene::text), ('cliente', s::text);
end $$;

-- ── 1 · El tope ──────────────────────────────────────────────────────────────
do $$ begin
  if public._conta_recobro_tope((select v::uuid from _fp where clave = 'nov')) <> 21600 then
    raise exception 'PRUEBA FP2f · 1: el tope de noviembre da %.', public._conta_recobro_tope((select v::uuid from _fp where clave = 'nov'));
  end if;
  if public._conta_recobro_tope((select v::uuid from _fp where clave = 'ene')) <> 21600 then raise exception 'PRUEBA FP2f · 1: el tope de enero no es 21600.'; end if;
  raise notice 'PRUEBA FP2f · 1: el tope cuenta lo arrastrado (216,00 €), y no suma recibos de otro cliente.';
end $$;

-- ── 2 · El aviso ─────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r uuid := (select v::uuid from _fp where clave = 'nov'); v_msg text;
begin
  begin
    perform public.conta_recobro_envio_empezar(r, 'aviso', true, true, 21600, null, 'Prueba FP2f');
    v_msg := 'pasa';
  exception when others then v_msg := sqlerrm; end;
  if v_msg like '%no cuadra%' then raise exception 'PRUEBA FP2f · 2: 216,00 € sobre noviembre aún para por el importe («%»).', v_msg; end if;
  begin
    perform public.conta_recobro_envio_empezar(r, 'aviso', true, true, 21601, null, 'Prueba FP2f');
    raise exception 'PRUEBA FP2f · 2: 216,01 € debió rechazarse.';
  exception when sqlstate '22023' then v_msg := sqlerrm; end;
  if v_msg not like '%no cuadra%(hasta 21600)%' then raise exception 'PRUEBA FP2f · 2: la frase del importe da «%».', v_msg; end if;
  raise notice 'PRUEBA FP2f · 2: el aviso acepta lo arrastrado y rechaza lo que se pasa (%).', v_msg;
end $$;

-- ── 3 · El enlace del recibo ─────────────────────────────────────────────────
do $$
declare r uuid := (select v::uuid from _fp where clave = 'nov'); v_msg text;
begin
  perform public.conta_enlace_pago_recibo(r, 21600);
  begin
    perform public.conta_enlace_pago_recibo(r, 21601);
    raise exception 'PRUEBA FP2f · 3: 216,01 € debió rechazarse en el enlace.';
  exception when sqlstate '22023' then v_msg := sqlerrm; end;
  if v_msg not like '%no cuadra%' then raise exception 'PRUEBA FP2f · 3: la frase del enlace da «%».', v_msg; end if;
  raise notice 'PRUEBA FP2f · 3: el enlace acepta lo arrastrado y rechaza lo que se pasa.';
end $$;
reset role;

-- ── 4 · Un recibo pagado de después no cuenta ────────────────────────────────
update public.conta_recibo_control set estado = 'pagado' where id = (select v::uuid from _fp where clave = 'ene');
do $$ begin
  if public._conta_recobro_tope((select v::uuid from _fp where clave = 'nov')) <> 21400 then
    raise exception 'PRUEBA FP2f · 4: con enero pagado, el tope da %.', public._conta_recobro_tope((select v::uuid from _fp where clave = 'nov'));
  end if;
  raise notice 'PRUEBA FP2f · 4: un recibo pagado no cuenta (queda diciembre, 214,00 €).';
end $$;

-- ── 5 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261214T1720_fp2f_tope_arrastre.down.sql
do $$ begin
  if to_regprocedure('public._conta_recobro_tope(uuid)') is not null then raise exception 'PRUEBA FP2f · 5: el tope sigue.'; end if;
  if strpos(pg_get_functiondef('public.conta_enlace_pago_recibo(uuid,integer)'::regprocedure), '_conta_recobro_tope') > 0
     or strpos(pg_get_functiondef('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)'::regprocedure), '_conta_recobro_tope') > 0 then
    raise exception 'PRUEBA FP2f · 5: las funciones no han vuelto a las de antes.';
  end if;
  raise notice 'PRUEBA FP2f · 5: la vuelta atrás deja las dos funciones como estaban.';
end $$;

rollback;
