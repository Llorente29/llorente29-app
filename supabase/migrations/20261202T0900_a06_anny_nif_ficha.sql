-- supabase/migrations/20261202T0900_a06_anny_nif_ficha.sql
--
-- A06 · DATOS de la autónoma (Julio, 02/12): el NIF de UNA ficha. Solo su empresa (dc43e21d-…): QBO no se toca.
--
-- La ficha e479e16c-… (atada al cliente 1508 de su Cegid) tiene en party.tax_id un NIE antiguo. Su NIF bueno es el del
-- cliente 1508 en conta_cegid_cliente de la autónoma, que es también el que trae ya Bitrix24 (conta_gestoria_ficha.ficha
-- ->>'nif'). Se copia por SQL desde conta_cegid_cliente: el valor no se escribe en ningún fichero.
--
-- Por el mismo camino que «Datos de los clientes» al guardar un NIF (conta_cliente_dato_guardar → _conta_cliente_dato_escribir,
-- R23h): party.tax_id normalizado con party_nif, customer_fiscal.tax_id_type, el cambio apuntado en conta_cliente_dato_cambio
-- y el aviso «Cambiado a mano en Bitrix24» cerrado con _conta_crm_choques_cerrar. Se replica en vez de llamarla porque
-- aquí no hay usuario (conta_nombre_actor() sale nulo y hecho_por_nombre no admite nulo): quien = «Julio (02/12, A06)».
--
-- PARA si el NIF del 1508 es nulo o no vale, si no coincide con el de Bitrix24 de esa ficha, si otra ficha de la cuenta
-- ya lo tiene, si la ficha no está atada al 1508 o si al acabar sigue vigente el aviso de choque del NIF.
--
-- destruye: update sobre party (tax_id de una ficha) y customer_fiscal, y update de conta_gestoria_diferencia (vigente =
-- false); insert en conta_cliente_dato_cambio. Por eso pide autorizo. Con su respaldo (conta_respaldo_a06_nif) para la
-- vuelta atrás. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T0900_a06_anny_nif_ficha.down.sql

create table if not exists public.conta_respaldo_a06_nif (
  party_id      uuid primary key,
  company_id    uuid not null,
  tax_id        text,
  tax_id_type   text,
  diferencias   uuid[] not null default '{}',
  at            timestamptz not null default now()
);
comment on table public.conta_respaldo_a06_nif is
  'A06 · Cómo estaba, antes de la 0900, la ficha de la autónoma a la que se puso el NIF de su cliente 1508 de Cegid (y los avisos de choque que cerró): para la vuelta atrás.';
alter table public.conta_respaldo_a06_nif enable row level security;
revoke all on public.conta_respaldo_a06_nif from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_party constant uuid := 'e479e16c-bc5c-4a69-818e-08e51202f85f';
  v_cod   constant int  := 1508;
  v_quien constant text := 'Julio (02/12, A06)';
  v_cuenta uuid; v_nif text; v_bitrix text; v_antes text; v_abiertas uuid[]; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A06 · 0900: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id into v_cuenta from public.company where id = v_e;
  if not exists (select 1 from public.party where id = v_party and account_id = v_cuenta) then
    raise exception 'A06 · 0900: la ficha % no es de la cuenta de la autónoma. No se toca nada.', v_party;
  end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_party and codigo_cliente = v_cod) then
    raise exception 'A06 · 0900: la ficha % no está atada al cliente % de su Cegid. No se toca nada.', v_party, v_cod;
  end if;
  select public.party_nif(nif) into v_nif from public.conta_cegid_cliente where company_id = v_e and codigo = v_cod;
  if v_nif is null or public._conta_nif_clase(v_nif) = '' then
    raise exception 'A06 · 0900: el cliente % de su Cegid no tiene un NIF que valga. No se toca nada.', v_cod;
  end if;
  select public.party_nif(ficha->>'nif') into v_bitrix from public.conta_gestoria_ficha where party_id = v_party and account_id = v_cuenta
   order by leido_at desc nulls last limit 1;
  if v_bitrix is distinct from v_nif then
    raise exception 'A06 · 0900: el NIF del cliente % de Cegid no es el que trae Bitrix24 para la ficha. No se toca nada.', v_cod;
  end if;
  if exists (select 1 from public.party o where o.account_id = v_cuenta and o.id <> v_party and public.party_nif(o.tax_id) = v_nif) then
    raise exception 'A06 · 0900: ese NIF ya lo tiene otra ficha de la cuenta: hay que juntarlas antes. No se toca nada.';
  end if;
  select tax_id into v_antes from public.party where id = v_party;
  if v_antes is not distinct from v_nif then
    raise exception 'A06 · 0900: la ficha ya tiene ese NIF: no hay nada que hacer (¿ya aplicada?).';
  end if;
  select coalesce(array_agg(id order by id), '{}') into v_abiertas from public.conta_gestoria_diferencia
   where party_id = v_party and tipo = 'bitrix_cambiado' and vigente;

  -- El respaldo.
  insert into public.conta_respaldo_a06_nif (party_id, company_id, tax_id, tax_id_type, diferencias)
  select v_party, v_e, v_antes, (select tax_id_type from public.customer_fiscal where party_id = v_party), v_abiertas;

  -- Lo de «Datos de los clientes» al guardar un NIF (_conta_cliente_dato_escribir, campo nif).
  insert into public.customer_fiscal (party_id, account_id) values (v_party, v_cuenta) on conflict (party_id) do nothing;
  update public.party set tax_id = v_nif, updated_at = now() where id = v_party;
  update public.customer_fiscal set tax_id_type = coalesce(tax_id_type, 'nif_es'), updated_at = now() where party_id = v_party;
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  values (v_cuenta, v_e, v_party, 'nif', v_antes, v_nif, 'Cegid',
          'Decisión de Julio (02/12): el NIF de su cliente 1508 de Cegid, el mismo que trae Bitrix24; el de antes era un NIE antiguo.',
          'elegido', null, null, v_quien);
  perform public._conta_crm_choques_cerrar(v_party);

  -- Al acabar: la ficha con el NIF de Cegid y sin aviso de choque del NIF vigente.
  if (select tax_id from public.party where id = v_party) is distinct from v_nif then
    raise exception 'A06 · 0900: la ficha no ha quedado con el NIF de su Cegid: PARA.';
  end if;
  select count(*) into v_n from public.conta_gestoria_diferencia
   where party_id = v_party and tipo = 'bitrix_cambiado' and vigente and datos->>'campo' = 'NIF';
  if v_n <> 0 then
    raise exception 'A06 · 0900: sigue vigente % aviso de choque del NIF con Bitrix24: PARA.', v_n;
  end if;
  raise notice 'A06 · 0900: la ficha tiene el NIF de su cliente % de Cegid; avisos de choque abiertos antes: %.', v_cod, coalesce(array_length(v_abiertas, 1), 0);
end $$;
