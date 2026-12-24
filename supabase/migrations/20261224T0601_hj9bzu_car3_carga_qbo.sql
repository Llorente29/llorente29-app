-- supabase/migrations/20261224T0601_hj9bzu_car3_carga_qbo.sql
--
-- CAR3 · La carga de las carteras de QBO (Julio, 23/12: «Sí, prepáralo en Sumied»: cargar lo seguro, sin avisar a nadie;
-- lo que depende de Anny espera). Solo la cuenta de QBO, por su id (regla 9). Solo UUID y números de usuario de Bitrix24:
-- ningún nombre (repositorio público). Sin usuarios nuevos: todo queda «a la espera» y las vigentes siguen mandando.
--
--   · 4 personas sin usuario (39, 1669, 2198, 37); departamento, suplente y áreas de las 9 personas donde faltan.
--   · 7 carteras: Roble 39, Olivo 82, Encina 78, Cedro 33, Tilo 29 (contable, 261), Renta 263 y Laboral 29.
--     El general lo llevan Roble, Olivo y Encina (199). Cedro y Tilo, no, hasta que conteste Anny.
--   · Un cambio «carga» por cartera, para deshacer. Si las cuentas o las huellas no salen, aborta entera.
--
-- AUTORIZO: cambia datos de clientes (las propuestas de Bitrix24 pendientes en esas áreas pasan a «sustituida») y de 9
-- personas del equipo. Antes guarda cómo estaba todo en conta_car3_respaldo.
-- Con «sin avisos»: ni aviso, ni correo, ni alta, ni reparto de tareas. La carga lo comprueba.
-- En una base sin la cuenta de QBO (staging, local) no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0601_hj9bzu_car3_carga_qbo.down.sql

set local lock_timeout = '20s';

create table if not exists public.conta_car3_respaldo (
  que text not null, clave text not null, fila jsonb not null, respaldado_at timestamptz not null default now(), primary key (que, clave)
);
comment on table public.conta_car3_respaldo is 'CAR3 · Cómo estaban responsables, personas y áreas antes de cargar las carteras de QBO (para la vuelta atrás).';
alter table public.conta_car3_respaldo enable row level security;
revoke all on public.conta_car3_respaldo from anon, authenticated;

do $$
declare
  cta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  d_contab constant uuid := '7a8146b3-72e4-49a9-90eb-9ffc2d57ee9f';
  d_laboral constant uuid := '1a5f500d-b846-465c-a22c-68539d4cca95';
  d_renta constant uuid := 'f6325488-7840-43ce-a28f-9f778e5a45b3';
  laboral constant uuid[] := array[
    '0923e5ab-c247-4ed9-9318-dc7e1d68e6f1', '0df2c250-69ad-458e-8b53-a60aeb9623b5', '135187cb-8260-498f-bcda-fd2221b04cb9',
    '164e07ad-2c82-4553-92f9-7f09dac9f925', '1c282423-f951-4c84-8e5d-54f34e727dfd', '1d6dda0f-8a9e-44e9-aa05-1183aec306b2',
    '3049734c-8384-4fb9-9bb0-acfef5681550', '31397d83-8f89-4c5d-9271-a59e6a371138', '39ee3d3c-2ce5-4f47-864c-d70f3a2c6bf1',
    '3a603a26-8a7e-4996-81c6-295ad2079012', '3abb2fce-c523-4df5-85ea-b696b0ead0d6', '47e73374-c190-4fec-b58e-d6698ec48fe9',
    '530c7a83-b2c6-4581-b97c-d58b57f71f45', '597f3bf4-51df-4f61-b8ff-250239b478be', '59b3766b-c3fb-4c35-b434-ae9dd6903603',
    '6564d168-2d29-41e5-a466-c79928fc5f35', '84cae18e-d15e-43ff-9ce9-e4d374387ded', '954e9328-b6d7-4a28-ba10-4e06d6b20e82',
    'b693d406-63f2-4917-afcf-be7e3ee81f58', 'bad30c95-ede3-4fc4-b461-defbaa038577', 'c6b6f7a8-949e-40e4-a9c3-a5f50fe30229',
    'ce6e1ef7-6746-46fb-9c39-ab46bf181259', 'd710f449-0b81-4689-a953-afd05ee63003', 'dcb22a74-a8cd-487a-a5ee-ced5f0ed7542',
    'f43460f8-e389-42f5-afea-16fb39d2cf76', 'f768c305-981c-4b94-acca-ec26cd3d90db', 'f8938378-aad9-4ba8-8806-583ab50fb640',
    'fd6a1db5-473b-407d-aeb7-ab7d8336cebe', 'febc32a5-cba2-4b29-b83b-6a9e34d47062'
  ]::uuid[];
  solo_laboral constant uuid[] := array['3570aa46-5aa7-4c95-a1b0-cfea608e1b56', '3abb2fce-c523-4df5-85ea-b696b0ead0d6']::uuid[];
  c record; v_cambio uuid; v_id uuid; v_pe uuid; v_parties uuid[]; v_huella text; v_n integer;
  v_vig text; v_avisos text; v_sin_resp bigint;
begin
  if not exists (select 1 from public.accounts where id = cta) then
    raise notice 'CAR3: esta base no tiene la cuenta de QBO. No se carga nada.';
    return;
  end if;
  if exists (select 1 from public.conta_crm_cartera where account_id = cta and borrado_at is null)
     or exists (select 1 from public.conta_crm_cartera_ajuste where account_id = cta) then
    raise exception 'CAR3: la cuenta ya tiene carteras o ajuste. No se carga encima.';
  end if;
  perform set_config('conta_crm.sin_avisos', '1', true);

  select md5(coalesce(string_agg(r.id::text || coalesce(r.user_id::text, '-') || coalesce(r.cartera_id::text, '-'), '|' order by r.id), '')) into v_vig
    from public.conta_crm_cliente_responsable r where r.account_id = cta and r.estado = 'vigente';
  select (select count(*) from public.conta_crm_aviso where account_id = cta) || '/' ||
         (select count(*) from public.conta_crm_correo_cola where account_id = cta) || '/' ||
         (select count(*) from public.conta_crm_alta_pendiente where account_id = cta) into v_avisos;
  select count(*) into v_sin_resp from public.conta_crm_cliente_responsable
   where account_id = cta and estado = 'propuesta' and area = 'general' and user_id is not null;

  -- El reparto contable, con la regla comprobada el 23/12 (da los 263 del Excel).
  create temporary table car3_reparto on commit drop as
  with activos as (
    select e.party_id from public.conta_crm_cliente_estado e where e.account_id = cta and e.estado = 'activo'
  ), v as (
    select party_id, array_agg(distinct valor) filter (where valor is not null) vs
      from public._conta_crm_bitrix_valores_area(cta) where area = 'contable' group by 1
  )
  select a.party_id, case
      when a.party_id = any (solo_laboral) then null
      when v.vs is null then 'Cedro'
      when cardinality(v.vs) > 1 then 'Roble'
      else case v.vs[1] when '36' then 'Roble' when '10' then 'Olivo' when '35' then 'Olivo' when '43' then 'Olivo'
                        when '1331' then 'Encina' when '39' then 'Cedro' when '1669' then 'Tilo' when '3' then 'Tilo'
                        when '38' then 'Tilo' else 'DESCONOCIDO' end end as cartera
    from activos a left join v using (party_id);

  select string_agg(coalesce(cartera, '-') || ' ' || n || ' ' || h, ', ' order by coalesce(cartera, '-') collate "C") into v_huella from (
    select cartera, count(*) n, md5(string_agg(party_id::text, '|' order by party_id::text collate "C")) h from car3_reparto group by 1) x;
  if v_huella is distinct from
     '- 2 95b189f1a5de0660be987e7937b82c0f, Cedro 33 307f7efd5534cd6066d99cbdd1bc7558, Encina 78 d4570528c9324bb717b1c08ad61fae81, '
     || 'Olivo 82 f0785bbd5ef6dd175065bdb7020580b4, Roble 39 da87dbef8ed9007d50415403b5efa0b1, Tilo 29 38dbd4116bc31e52b734267d4241fa9f' then
    raise exception 'CAR3: el reparto ya no es el comprobado: %', v_huella;
  end if;
  if (select count(*) from car3_reparto where party_id = any (laboral)) <> 29 or cardinality(laboral) <> 29 then
    raise exception 'CAR3: los 29 de laboral ya no son todos clientes activos.';
  end if;

  -- Cómo estaba.
  insert into public.conta_car3_respaldo (que, clave, fila)
  select 'responsable', r.id::text, to_jsonb(r) from public.conta_crm_cliente_responsable r
   where r.account_id = cta and r.party_id in (select party_id from car3_reparto);
  insert into public.conta_car3_respaldo (que, clave, fila)
  select 'persona', p.id::text, to_jsonb(p) from public.conta_crm_persona p
   where p.account_id = cta and p.bitrix_id in ('36', '10', '1331', '3', '39', '1669', '2198', '37');

  -- 1 · Las personas. Sin nombre ni usuario: el nombre lo pone la copia.
  insert into public.conta_crm_persona (account_id, bitrix_id)
  select cta, x.b from (values ('39'), ('1669'), ('2198'), ('37')) x(b)
   where not exists (select 1 from public.conta_crm_persona p where p.account_id = cta and p.bitrix_id = x.b);
  if (select count(*) from public.conta_crm_persona p where p.account_id = cta and p.baja_at is null
        and p.bitrix_id in ('36', '10', '1331', '3', '39', '1669', '2198', '37')) <> 8 then
    raise exception 'CAR3: falta alguna de las 8 personas, o está de baja.';
  end if;
  -- Departamento solo a quien no tiene (los jefes de otro, 10 y 1331, no cambian).
  update public.conta_crm_persona p set departamento_id = x.d, cambiado_at = now()
    from (values ('36', d_contab), ('39', d_contab), ('1669', d_contab), ('2198', d_laboral), ('37', d_renta)) x(b, d)
   where p.account_id = cta and p.bitrix_id = x.b and p.departamento_id is null;
  update public.conta_crm_persona p set suplente_id = s.id, cambiado_at = now()
    from (values ('36', '39'), ('39', '36'), ('1669', '39'), ('1331', '1669'), ('2198', '1331')) x(b, sb)
    join public.conta_crm_persona s on s.account_id = cta and s.bitrix_id = x.sb
   where p.account_id = cta and p.bitrix_id = x.b and p.suplente_id is null;
  with puestas as (
    insert into public.conta_crm_persona_area (account_id, persona_id, area)
    select cta, p.id, x.a
      from (values ('36', 'contable'), ('10', 'contable'), ('1331', 'contable'), ('1331', 'laboral'), ('3', 'renta'),
                   ('39', 'contable'), ('1669', 'contable'), ('2198', 'laboral'), ('37', 'renta')) x(b, a)
      join public.conta_crm_persona p on p.account_id = cta and p.bitrix_id = x.b
    on conflict (persona_id, area) do nothing
    returning persona_id, area)
  insert into public.conta_car3_respaldo (que, clave, fila)
  select 'area_puesta', persona_id || '|' || area, jsonb_build_object('persona_id', persona_id, 'area', area) from puestas;

  -- 2 · Las carteras, cada una con su único cambio «carga».
  for c in
    select * from (values ('Roble', 'contable', '36', true, 1), ('Olivo', 'contable', '10', true, 2), ('Encina', 'contable', '1331', true, 3),
      ('Cedro', 'contable', '39', false, 4), ('Tilo', 'contable', '1669', false, 5), ('Laboral', 'laboral', '2198', false, 6),
      ('Renta', 'renta', '37', false, 7)) x(nombre, area, titular, general, orden) order by orden
  loop
    v_cambio := public._conta_crm_cartera_cambio_nuevo(cta, 'carga', null);
    v_id := (public._conta_crm_cartera_guardar_hacer(cta, null,
      jsonb_build_object('nombre', c.nombre, 'area', c.area, 'lleva_general', c.general, 'orden', c.orden), v_cambio) ->> 'id')::uuid;
    select p.id into strict v_pe from public.conta_crm_persona p where p.account_id = cta and p.bitrix_id = c.titular;
    perform public._conta_crm_cartera_titular_hacer(cta, v_id, v_pe, false, v_cambio);
    select array_agg(party_id order by party_id) into v_parties from car3_reparto r
     where case c.nombre when 'Renta' then true when 'Laboral' then r.party_id = any (laboral) else r.cartera = c.nombre end;
    perform public._conta_crm_cartera_mover_hacer(cta, v_parties, c.area, v_id, v_cambio);
  end loop;
  insert into public.conta_crm_cartera_ajuste (account_id, area_general, sociedades_a, resto_a)
  select cta, 'contable', k.id, 'menos_cobro' from public.conta_crm_cartera k where k.account_id = cta and k.nombre = 'Roble' and k.borrado_at is null;

  -- 3 · Comprobaciones: si algo no sale, no queda nada.
  select string_agg(k.nombre || ' ' || (select count(*) from public.conta_crm_cartera_cliente m where m.cartera_id = k.id), ', ' order by k.orden)
    into v_huella from public.conta_crm_cartera k where k.account_id = cta and k.borrado_at is null;
  if v_huella is distinct from 'Roble 39, Olivo 82, Encina 78, Cedro 33, Tilo 29, Laboral 29, Renta 263' then
    raise exception 'CAR3: las carteras no quedan como se esperaba: %', v_huella;
  end if;
  select string_agg(area || ' ' || n, ', ' order by area) into v_huella from (
    select area, count(*) n from public.conta_crm_cliente_responsable
     where account_id = cta and estado = 'propuesta' and cartera_id is not null and user_id is null and aceptada_at is not null group by area) x;
  if v_huella is distinct from 'contable 261, general 199, laboral 29, renta 263' then
    raise exception 'CAR3: a la espera no salen las cifras: %', v_huella;
  end if;
  if v_vig is distinct from (select md5(coalesce(string_agg(r.id::text || coalesce(r.user_id::text, '-') || coalesce(r.cartera_id::text, '-'), '|' order by r.id), ''))
       from public.conta_crm_cliente_responsable r where r.account_id = cta and r.estado = 'vigente') then
    raise exception 'CAR3: ha cambiado alguna fila vigente.';
  end if;
  if v_avisos is distinct from ((select count(*) from public.conta_crm_aviso where account_id = cta) || '/' ||
       (select count(*) from public.conta_crm_correo_cola where account_id = cta) || '/' ||
       (select count(*) from public.conta_crm_alta_pendiente where account_id = cta)) then
    raise exception 'CAR3: la carga ha creado avisos, correos o altas.';
  end if;
  select count(*) into v_n from public.conta_crm_cliente_responsable
   where account_id = cta and estado = 'propuesta' and area = 'general' and user_id is not null;
  if v_n <> v_sin_resp then raise exception 'CAR3: cambiaría el parte de clientes sin responsable (% a %).', v_sin_resp, v_n; end if;
  perform set_config('conta_crm.sin_avisos', '', true);
end $$;
