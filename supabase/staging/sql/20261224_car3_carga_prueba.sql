-- supabase/staging/sql/20261224_car3_carga_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CAR3 (20261224T0600 y 0601), que van delante. Todo con ROLLBACK.
-- Nombra lo que cambia: public._conta_crm_cartera_titular_hacer, public.conta_crm_carteras y
-- public.conta_crm_cartera_clientes (el nombre de quien viene de la copia). La carga, en una base sin la cuenta de QBO,
-- no hace nada; sus cuentas y huellas se comprueban solas en el ensayo de producción.
-- Gente y clientes inventados, en la cuenta A de la semilla C01.
-- sin usuario: llama a las internas y a conta_crm_carteras sin sesión, como la carga; los permisos de usuario los prueba el CAR1.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CAR3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_party uuid; v_pe uuid; v_su uuid; v_id uuid; j jsonb;
begin
  if not exists (select 1 from public.accounts where id = 'f4e8032d-510a-4e57-914c-4b67732d8655')
     and exists (select 1 from public.conta_car3_respaldo) then
    raise exception 'PRUEBA CAR3 · 1: la carga ha hecho algo en una base sin la cuenta de QBO.';
  end if;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre) values (a, '990001', 'Titular De La Copia'), (a, '990002', 'Suplente De La Copia');
  insert into public.conta_crm_persona (account_id, bitrix_id) values (a, '990002') returning id into v_su;
  insert into public.conta_crm_persona (account_id, bitrix_id, suplente_id) values (a, '990001', v_su) returning id into v_pe;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba CAR3', public.party_nif('00000081T'), 'manual') returning id into v_party;
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque, cobro_al_mes) values (v_party, a, 'activo', 'prueba', 10);
  v_id := (public._conta_crm_cartera_guardar_hacer(a, null, '{"nombre":"Prueba CAR3","area":"contable"}') ->> 'id')::uuid;
  j := public._conta_crm_cartera_titular_hacer(a, v_id, v_pe, false);
  if j ->> 'frase' <> 'Prueba CAR3 pasa a Titular De La Copia. Todavía no tiene clientes.' then
    raise exception 'PRUEBA CAR3 · 2: la frase no nombra al titular: %', j ->> 'frase';
  end if;
  perform public._conta_crm_cartera_mover_hacer(a, array[v_party], 'contable', v_id);
  select x into j from jsonb_array_elements(public.conta_crm_carteras(a) -> 'carteras') x where x ->> 'id' = v_id::text;
  if j -> 'titular' ->> 'nombre' is distinct from 'Titular De La Copia' or j -> 'suplente' ->> 'nombre' is distinct from 'Suplente De La Copia' then
    raise exception 'PRUEBA CAR3 · 3: Carteras no nombra a quien viene de la copia: %', j;
  end if;
  if public.conta_crm_cartera_clientes(a, v_id, 'contable') is null then raise exception 'PRUEBA CAR3 · 4: la lista no sale.'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_cartera_persona_nombre(uuid,uuid)', 'execute') then
    raise exception 'PRUEBA CAR3 · 5: la del nombre no es para usuarios.';
  end if;
  raise notice 'PRUEBA CAR3: 5 de 5.';
end $$;
rollback;
