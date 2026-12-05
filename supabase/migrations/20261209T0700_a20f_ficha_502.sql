-- supabase/migrations/20261209T0700_a20f_ficha_502.sql
--
-- A20f · El cliente 502 de QBO se factura a la ficha de su titular, la persona física de su Cegid (con su NIF), no a la de la
-- sociedad de baja a la que se ató el 26/11 por el correo de GoCardless. «Emitir las facturas» de noviembre para con «Al cliente
-- 502 le falta el NIF en su ficha: no se emite» (03/12, 17:25): la ficha atada (party e89f74ef-…, de Bitrix24, de baja) no tiene
-- NIF, y no se le puede poner: ese NIF ya es de otra ficha de la cuenta (party 8a87f966-…, de Bitrix24, la del titular, con sus
-- facturas y su 430 en QBO). Lo decidió Julio el 03/12 (17:30): atar el 502 a la ficha del titular, con la dirección de Cegid.
-- Cambio de datos sobre lo que existe. No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
-- Esta tanda:
--   1 · La fila de cobro del 502 en QBO (conta_cobro_cliente: código, forma de cobro, cliente de GoCardless) pasa entera de la
--       ficha de la sociedad a la del titular (su party_id). La de la otra empresa (la de la autónoma) no se toca.
--   2 · Queda apuntado como un «Atar» a mano del 502 a la ficha del titular (conta_cegid_atado, como _conta_cegid_atar).
--   3 · La ficha del titular, con el nombre fiscal y la dirección de su Cegid tal como ya los tenía la ficha atada (calle y CP de
--       Cegid; la población confirmada, Alcorcón, que es la del CP), cada campo apuntado en conta_cliente_dato_cambio (fuente
--       Cegid, «elegido», un lote). La de Bitrix24 tenía la calle con otro CP dentro y sin población.
--   Su disparador (conta_r23r_revisada_al_decidir) vuelve a dar por revisada la factura del 502 de noviembre (una revisión por
--   otra, mismo total). Los mandatos, la tarifa y los recibos de GoCardless siguen en la ficha de la sociedad: juntar las dos
--   fichas va aparte.
--
-- Guarda, antes de escribir nada: el 502 de Cegid con NIF, nombre fiscal, calle y CP; en QBO, el 502 atado a la ficha de la
-- sociedad (y a ninguna otra), sin NIF; la ficha del titular de la cuenta, con el NIF del 502 de Cegid, su fila de
-- customer_fiscal y sin fila de cobro en QBO; la ficha de la sociedad con el nombre fiscal, la calle y el CP de Cegid y
-- población. Si algo no es así, PARA sin tocar nada. Al acabar, comprueba lo que mira la emisión de la ficha del 502 (por el
-- código: NIF, calle, CP y población) y que su NIF y su nombre son los de Cegid: si no, PARA.
-- Cómo estaban la fila de cobro y la ficha fiscal del titular queda en conta_respaldo_a20f, para la vuelta atrás.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF, nombres ni direcciones (T11): se copian y comparan en SQL.
-- Nada en el camino del pedido.
--
-- destruye: update sobre conta_cobro_cliente (party_id) y customer_fiscal; insert en conta_cegid_atado y
-- conta_cliente_dato_cambio. Por eso pide autorizo.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0700_a20f_ficha_502.down.sql

create table if not exists public.conta_respaldo_a20f (
  tabla  text not null,
  fila   text not null,
  antes  jsonb not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a20f is
  'A20f · Cómo estaban, antes de la 0700, la fila de cobro del 502 en QBO y la ficha fiscal del titular del 502: para la vuelta atrás.';
alter table public.conta_respaldo_a20f enable row level security;
revoke all on public.conta_respaldo_a20f from public, anon, authenticated;

do $ficha$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_soc   constant uuid := 'e89f74ef-98ff-4b1d-a4e1-783048fb7a37';
  v_tit   constant uuid := '8a87f966-11d3-433c-a46c-a3b6ff00851b';
  v_quien constant text := 'Julio Gª Colón (03/12, A20f)';
  v_porque constant text := 'Decisión de Julio (03/12): el 502 se factura al titular de su Cegid, con los datos de Cegid.';
  v_lote  uuid := gen_random_uuid();
  k public.conta_cegid_cliente; fs public.customer_fiscal; ft public.customer_fiscal; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20f · 0700: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  select * into k from public.conta_cegid_cliente where company_id = v_e and codigo = 502;
  if k.codigo is null or public.party_nif(k.nif) is null or coalesce(btrim(k.nombre_fiscal), '') = '' or coalesce(btrim(k.direccion), '') = ''
     or coalesce(btrim(k.codigo_postal), '') !~ '^\d{5}$' then
    raise exception 'A20f · 0700: el 502 de Cegid no tiene NIF, nombre fiscal, calle y CP: PARA.';
  end if;
  if (select count(*) from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 502) <> 1
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 502 and party_id = v_soc) then
    raise exception 'A20f · 0700: en QBO, el 502 no está atado (solo) a la ficha de la sociedad: PARA.';
  end if;
  if not exists (select 1 from public.party where id = v_soc and account_id = v_acc and tax_id is null) then
    raise exception 'A20f · 0700: la ficha de la sociedad no es de la cuenta o ya tiene NIF: PARA.';
  end if;
  if not exists (select 1 from public.party where id = v_tit and account_id = v_acc and tax_id = public.party_nif(k.nif)) then
    raise exception 'A20f · 0700: la ficha del titular no es de la cuenta o su NIF no es el del 502 de Cegid: PARA.';
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_tit) then
    raise exception 'A20f · 0700: la ficha del titular ya tiene fila de cobro en QBO: PARA.';
  end if;
  select * into fs from public.customer_fiscal where party_id = v_soc;
  select * into ft from public.customer_fiscal where party_id = v_tit;
  if fs.party_id is null or ft.party_id is null then raise exception 'A20f · 0700: falta la ficha fiscal de una de las dos fichas: PARA.'; end if;
  if fs.legal_name is distinct from btrim(k.nombre_fiscal) or fs.fiscal_street is distinct from btrim(k.direccion)
     or fs.fiscal_postal_code is distinct from btrim(k.codigo_postal) or coalesce(btrim(fs.fiscal_city), '') = '' then
    raise exception 'A20f · 0700: la ficha de la sociedad no tiene el nombre, la calle y el CP de Cegid con población: PARA.';
  end if;

  -- El respaldo, para la vuelta atrás.
  insert into public.conta_respaldo_a20f (tabla, fila, antes)
  select 'conta_cobro_cliente', c.party_id::text, to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = v_soc
  union all select 'customer_fiscal', v_tit::text, to_jsonb(ft)
  union all select 'lote', v_lote::text, jsonb_build_object('quien', v_quien);

  -- 3 · La ficha del titular, con el nombre y la dirección de Cegid (como ya los tenía la ficha atada), cada campo apuntado.
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  select v_acc, v_e, v_tit, x.campo, x.antes, x.nuevo, 'Cegid', v_porque, 'elegido', v_lote, null, v_quien
    from (values ('nombre', ft.legal_name, fs.legal_name), ('calle', ft.fiscal_street, fs.fiscal_street), ('cp', ft.fiscal_postal_code, fs.fiscal_postal_code),
                 ('ciudad', ft.fiscal_city, fs.fiscal_city), ('provincia', ft.fiscal_province, coalesce(fs.fiscal_province, nullif(btrim(k.provincia), '')))) x(campo, antes, nuevo)
   where x.nuevo is not null and x.nuevo is distinct from x.antes;
  update public.customer_fiscal
     set legal_name = fs.legal_name, fiscal_street = fs.fiscal_street, fiscal_postal_code = fs.fiscal_postal_code, fiscal_city = fs.fiscal_city,
         fiscal_province = coalesce(fs.fiscal_province, nullif(btrim(k.provincia), ''), fiscal_province),
         ciudad_confirmada_at = now(), ciudad_confirmada_por = v_quien, updated_at = now()
   where party_id = v_tit;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20f · 0700: % fichas fiscales cambiadas en vez de 1: PARA.', v_n; end if;

  -- 1 · La fila de cobro del 502 en QBO, entera, a la ficha del titular.
  update public.conta_cobro_cliente set party_id = v_tit, updated_at = now(), updated_by_name = v_quien
   where company_id = v_e and party_id = v_soc and codigo_cliente = 502;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20f · 0700: % filas de cobro cambiadas en vez de 1: PARA.', v_n; end if;

  -- 2 · Apuntado como «Atar» a mano.
  insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, codigo_antes, como, quien)
  values (v_e, v_acc, v_tit, 502, null, 'a_mano', v_quien);

  -- Al acabar: lo que mira la emisión de la ficha del 502, y su NIF y su nombre, los de Cegid.
  select count(*) into v_n
    from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_acc
    join public.customer_fiscal cf on cf.party_id = p.id
   where c.company_id = v_e and c.codigo_cliente = 502 and p.tax_id = public.party_nif(k.nif)
     and coalesce(cf.legal_name, p.name) = btrim(k.nombre_fiscal)
     and coalesce(btrim(cf.fiscal_street), '') <> '' and coalesce(btrim(cf.fiscal_postal_code), '') <> '' and coalesce(btrim(cf.fiscal_city), '') <> '';
  if v_n <> 1 then raise exception 'A20f · 0700: después, la ficha del 502 no pasa lo que mira la emisión: PARA.'; end if;

  raise notice 'A20f · 0700: el 502 de QBO, atado a la ficha de su titular, con el NIF, el nombre y la dirección de Cegid (% campos apuntados).',
    (select count(*) from public.conta_cliente_dato_cambio where lote = v_lote);
end $ficha$;
