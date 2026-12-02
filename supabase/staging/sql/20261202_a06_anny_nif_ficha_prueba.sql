-- supabase/staging/sql/20261202_a06_anny_nif_ficha_prueba.sql
--
-- SOLO STAGING. Prueba del A06 (20261202T0900_a06_anny_nif_ficha) y de su vuelta atrás, sobre datos. Todo en una
-- transacción con ROLLBACK: staging no cambia.
--
-- En staging no existe la empresa de la autónoma: se crea aquí, en la cuenta A de las semillas, con todo INVENTADO (T11):
-- nombres «Ficha A06 …», NIF y NIE de prueba a la vista (empiezan por ceros) y sin un dato de nadie. La ficha que la
-- migración nombra por su id se crea con ese id, atada al cliente 1508 de su Cegid, con un NIE «antiguo», su ficha de
-- Bitrix24 con el NIF bueno y su aviso «Cambiado a mano en Bitrix24» vigente (origen lectura), como en producción hoy.
-- Los caminos: 2 la migración; 3 lo que deja (y que la otra ficha de la cuenta no se toca); 4 la vuelta atrás lo deja
-- todo como estaba (la misma huella de antes).
-- La ejecuta antes-de-subir (regla 8) y la prueba de staging de la rama.
-- sin usuario: son datos que aplica el workflow de producción (la 0900) y su vuelta atrás, no los ejecuta nadie desde la app.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A06: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') then
    raise exception 'PRUEBA A06 · 0: en esta base ya existe la empresa de la autónoma: la prueba no la pisa.';
  end if;
  if to_regclass('public.conta_respaldo_a06_nif') is not null then
    raise exception 'PRUEBA A06 · 0: la 0900 ya está aplicada en esta base.';
  end if;
end $$;
set local statement_timeout = '120s';

-- Preparar (como postgres, sin disparadores ni claves ajenas) -----------------------------
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_p constant uuid := 'e479e16c-bc5c-4a69-818e-08e51202f85f';
begin
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Autónoma de Prueba A06', 'Autónoma A06', '00000000T');
  insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Ficha A06', 'X0000002W');
  insert into public.customer_fiscal (party_id, account_id) values (v_p, v_acc);
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 1508, 'Cliente A06', '00000001-r');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, 1508);
  insert into public.conta_gestoria_ficha (account_id, crm, tipo_ficha, id_externo, party_id, ficha, leido_at)
  values (v_acc, 'bitrix24', 'empresa', 'A06-1', v_p, jsonb_build_object('nif', '00000001R'), now());
  insert into public.conta_gestoria_lectura (id, account_id, origen, entorno, por) values ('a0600000-0000-4000-8000-000000000001', v_acc, 'crm', 'pruebas', 'persona');
  insert into public.conta_gestoria_diferencia (account_id, lectura_id, company_id, party_id, tipo, porque_codigo, porque, datos)
  values (v_acc, 'a0600000-0000-4000-8000-000000000001', null, v_p, 'bitrix_cambiado', 'bitrix_cambiado', 'Prueba A06',
          jsonb_build_object('campo', 'NIF', 'en_bitrix', '00000001R', 'sumied', 'X0000002W', 'origen', 'lectura'));
  -- Otra ficha de la cuenta, para el «PARA» de «otra ficha ya lo tiene».
  insert into public.party (id, account_id, name, tax_id) values ('a0600000-0000-4000-8000-000000000002', v_acc, 'Ficha A06 otra', '00000003A');
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select p.tax_id from public.party p where p.id = 'e479e16c-bc5c-4a69-818e-08e51202f85f'), '')
    || '#' || coalesce((select tax_id_type from public.customer_fiscal where party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f'), '')
    || '#' || (select string_agg(id || '|' || vigente, ';' order by id) from public.conta_gestoria_diferencia where party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f')
    || '#' || (select count(*) from public.conta_cliente_dato_cambio where party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f'))
$$;
create temp table _a06 (k text primary key, v text) on commit drop;
insert into _a06 select 'antes', pg_temp.huella();

-- 2 · La migración -------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261202T0900_a06_anny_nif_ficha.sql

-- 3 · Lo que deja ----------------------------------------------------------------------------------------------------------------
do $$
declare v_p constant uuid := 'e479e16c-bc5c-4a69-818e-08e51202f85f'; n int;
begin
  if (select tax_id from public.party where id = v_p) is distinct from '00000001R' then
    raise exception 'PRUEBA A06 · 3: la ficha no tiene el NIF de su cliente 1508 de Cegid, normalizado.';
  end if;
  if (select tax_id_type from public.customer_fiscal where party_id = v_p) is distinct from 'nif_es' then
    raise exception 'PRUEBA A06 · 3: el tipo de NIF de la ficha no es nif_es.';
  end if;
  if exists (select 1 from public.conta_gestoria_diferencia where party_id = v_p and tipo = 'bitrix_cambiado' and vigente) then
    raise exception 'PRUEBA A06 · 3: el aviso «Cambiado a mano en Bitrix24» sigue vigente.';
  end if;
  select count(*) into n from public.conta_cliente_dato_cambio
   where party_id = v_p and campo = 'nif' and valor_antes = 'X0000002W' and valor_nuevo = '00000001R' and fuente = 'Cegid' and hecho_por_nombre = 'Julio (02/12, A06)';
  if n <> 1 then raise exception 'PRUEBA A06 · 3: el cambio no está apuntado una vez en el historial (%).', n; end if;
  if (select tax_id from public.party where id = 'a0600000-0000-4000-8000-000000000002') <> '00000003A' then
    raise exception 'PRUEBA A06 · 3: ha tocado otra ficha.';
  end if;
  raise notice 'PRUEBA A06 · 3: la ficha con el NIF de su Cegid, el cambio apuntado y el aviso de choque cerrado.';
end $$;

-- 4 · La vuelta atrás ------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261202T0900_a06_anny_nif_ficha.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_a06_nif') is not null then
    raise exception 'PRUEBA A06 · 4: la vuelta atrás tiene que quitar la tabla de respaldo.';
  end if;
  if pg_temp.huella() <> (select v from _a06 where k = 'antes') then
    raise exception 'PRUEBA A06 · 4: la vuelta atrás no lo deja como estaba.';
  end if;
  raise notice 'PRUEBA A06 · 4: vuelta atrás: todo como antes (la misma huella), sin la tabla de respaldo.';
end $$;

rollback;
