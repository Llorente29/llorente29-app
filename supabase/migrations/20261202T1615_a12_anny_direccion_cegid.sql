-- supabase/migrations/20261202T1615_a12_anny_direccion_cegid.sql
--
-- A12 · DATOS de la autónoma (Julio, 02/12): la dirección de sus clientes, la de su Cegid. Solo su empresa
-- (dc43e21d-…): QBO no se toca.
--
-- «Emitir las facturas» de noviembre se para: 51 de sus 58 clientes no tienen en la ficha de Sumied la calle, el código
-- postal o la población (lo que mira conta_qbo_emitir: customer_fiscal.fiscal_street, fiscal_postal_code y fiscal_city).
-- Julio: «la dirección es la que esté en Cegid». Se rellena, para cada ficha de la empresa atada a un cliente de su Cegid
-- (conta_cobro_cliente.codigo_cliente = conta_cegid_cliente.codigo) a la que le falte alguna de las tres partes, desde
-- conta_cegid_cliente (direccion, codigo_postal, poblacion, provincia). Por SQL: ningún valor se escribe en este fichero.
--
-- Cómo, mirando cómo pinta la dirección el PDF (lote.ts › datosDeEmitida: la calle en una línea; «CP población
-- (provincia)» en la siguiente):
--   · «vacia»   la ficha sin calle: la calle de Cegid; el CP, la población y la provincia de Cegid donde falten.
--   · «partes»  la calle sola (sin CP ni población dentro): se queda; el CP, la población y la provincia de Cegid donde falten.
--   · «calle»   la calle de Sumied lleva dentro el CP o la población («CALLE … 28052 MADRID», «…, España»): con el CP y la
--               población rellenos saldrían repetidos en el PDF, así que la calle pasa a ser la de Cegid; el CP, la
--               población y la provincia de Cegid donde falten.
--   · «entera»  como «calle», pero el CP que ya tiene la ficha no es el de Cegid: son dos direcciones distintas, y la calle
--               de Cegid con el CP de Sumied no sería ninguna. La dirección entera pasa a ser la de Cegid (calle, CP,
--               población y provincia). Es el único caso en que se cambia un CP que ya estaba (se cuenta en el PR).
--   · «sumied»  SOLO el cliente 14 (Julio, 02/12, opción A): su calle en Cegid es «CL MADRID», sin número, y no se pone.
--               Se queda la de Sumied, partida en SQL desde su propio valor: la calle sin el « <CP> <población>» del final;
--               el CP, el que ya tiene; la población, el texto de detrás del CP; la provincia, la de Cegid si falta. PARA si
--               la calle no acaba en su CP y una población.
--   Nunca se pisa un dato que ya está salvo esos dos: la calle con el CP o la población dentro, y el CP de «entera».
--   No se toca (y se cuenta): la ficha que es también cliente de otra empresa de la cuenta (la dirección es de las dos y el
--   Cegid de la otra puede decir otra cosa), la ficha a la que Cegid no da la parte que falta, y la que quedaría con el CP
--   dentro de la calle (la calle de Cegid ya lo lleva): una factura con el CP repetido no se emite a ciegas.
-- Un CP de Cegid que no son cinco cifras de una provincia española no vale (la misma regla que «Datos de los clientes»).
--
-- Por el mismo camino que «Datos de los clientes» (_conta_cliente_dato_escribir, R23h): la fila de customer_fiscal si
-- falta, cada parte en su campo, la ciudad confirmada (como «elegido») y cada cambio apuntado en conta_cliente_dato_cambio,
-- todos del mismo lote. Se replica en vez de llamarla porque aquí no hay usuario: quien = «Julio (02/12, A12)».
--
-- Al acabar, PARA si alguno de los clientes de noviembre (las líneas mandadas de 2026-11) sigue sin poder emitir por la
-- dirección teniendo Cegid las tres partes. Lo que no tiene arreglo aquí (Cegid sin el dato) lo dice en un aviso.
--
-- destruye: insert y update sobre customer_fiscal (la dirección de las fichas de una empresa) e insert en
-- conta_cliente_dato_cambio. Por eso pide autorizo. Con su respaldo (conta_respaldo_a12_direccion) para la vuelta atrás.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T1615_a12_anny_direccion_cegid.down.sql

create table if not exists public.conta_respaldo_a12_direccion (
  party_id             uuid primary key,
  company_id           uuid not null,
  codigo_cliente       int  not null,
  caso                 text not null,
  habia_fila           boolean not null,
  fiscal_street        text,
  fiscal_postal_code   text,
  fiscal_city          text,
  fiscal_province      text,
  ciudad_confirmada_at  timestamptz,
  ciudad_confirmada_por text,
  lote                 uuid not null,
  at                   timestamptz not null default now()
);
comment on table public.conta_respaldo_a12_direccion is
  'A12 · Cómo estaba, antes de la 1615, la dirección de cada ficha de la autónoma que se rellenó desde su Cegid: para la vuelta atrás.';
alter table public.conta_respaldo_a12_direccion enable row level security;
revoke all on public.conta_respaldo_a12_direccion from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_14    constant int  := 14;  -- Julio (02/12, opción A): su dirección, la de Sumied partida (ver arriba)
  v_quien constant text := 'Julio (02/12, A12)';
  v_lote  constant uuid := gen_random_uuid();
  v_cuenta uuid; v_n int; v_txt text; x record;
  v_calle int := 0; v_cp int := 0; v_ciudad int := 0; v_prov int := 0; v_filas int := 0;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A12 · 1615: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id into v_cuenta from public.company where id = v_e;
  if exists (select 1 from public.conta_respaldo_a12_direccion) then
    raise exception 'A12 · 1615: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  -- Las fichas: de la cuenta, atadas a un cliente del Cegid de la empresa, con alguna parte de la dirección vacía.
  create temp table _a12 on commit drop as
  with b as (
    select c.party_id, c.codigo_cliente cod, f.party_id is not null habia_fila,
           exists (select 1 from public.conta_cobro_cliente o where o.party_id = c.party_id and o.company_id <> v_e) compartida,
           nullif(btrim(f.fiscal_street), '') s, nullif(btrim(f.fiscal_postal_code), '') cp, nullif(btrim(f.fiscal_city), '') ci,
           nullif(btrim(f.fiscal_province), '') pr,
           nullif(btrim(k.direccion), '') kd,
           case when btrim(k.codigo_postal) ~ '^\d{5}$' and exists (select 1 from public.conta_provincia_cp z where z.prefijo = left(btrim(k.codigo_postal), 2))
                then btrim(k.codigo_postal) end kcp,
           nullif(btrim(k.poblacion), '') kpo, nullif(btrim(k.provincia), '') kpr
      from public.conta_cobro_cliente c
      join public.party p on p.id = c.party_id and p.account_id = v_cuenta
      join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
      left join public.customer_fiscal f on f.party_id = c.party_id
     where c.company_id = v_e
       and (f.party_id is null or coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '')
  ), e as (
    select b.*, s is not null and (s ~ '\m\d{5}\M' or s ~* 'españa' or (ci is not null and strpos(upper(s), upper(ci)) > 0)
             or (kpo is not null and (rtrim(upper(s), ' ,.-)') = upper(kpo) or rtrim(upper(s), ' ,.-)') like '% ' || upper(kpo)
                                      or rtrim(upper(s), ' ,.-)') like '%,' || upper(kpo)))) embebida
      from b
  ), c as (
    select e.*, case when cod = v_14 then 'sumied' when s is null then 'vacia' when not embebida then 'partes'
                     when cp is not null and kcp is not null and cp <> kcp then 'entera' else 'calle' end caso
      from e
  )
  select c.*,
         case when caso = 'sumied' then nullif(btrim(regexp_replace(s, '[[:space:],]*\m' || cp || '\M.*$', '')), '')
              when caso = 'partes' then s else coalesce(kd, s) end ns,
         case when caso = 'sumied' then cp when caso = 'entera' then kcp else coalesce(cp, kcp) end ncp,
         case when caso = 'sumied' then coalesce(ci, nullif(btrim(substring(s from '\m' || cp || '\M[[:space:],]+(.+)$')), ''))
              when caso = 'entera' then kpo else coalesce(ci, kpo) end nci,
         case when caso = 'entera' then coalesce(kpr, pr) else coalesce(pr, kpr) end npr
    from c;

  -- El 14: su calle de Sumied tiene que acabar en su CP y una población; si no, no se adivina.
  if exists (select 1 from _a12 where caso = 'sumied' and (s is null or cp is null or ns is null or nci is null or strpos(ns, cp) > 0)) then
    raise exception 'A12 · 1615: la calle del cliente 14 no acaba en su código postal y una población: no se sabe partirla. No se toca nada.';
  end if;

  -- Un cliente de Cegid por ficha: si una ficha estuviera atada a dos, no se sabría cuál vale.
  select count(*) into v_n from (select party_id from _a12 group by 1 having count(*) > 1) d;
  if v_n > 0 then raise exception 'A12 · 1615: % fichas atadas a más de un cliente de Cegid: no se sabe cuál vale. No se toca nada.', v_n; end if;

  -- Lo que no se toca: la ficha que es también cliente de otra empresa de la cuenta (su dirección es de las dos, y el Cegid
  -- de la otra puede decir otra cosa); Cegid no da lo que falta; o el CP quedaría dentro de la calle (saldría repetido).
  select string_agg(cod::text, ', ' order by cod) into v_txt from _a12 where compartida;
  if v_txt is not null then raise notice 'A12 · 1615: fichas que son también clientes de otra empresa (no se tocan): clientes %.', v_txt; end if;
  delete from _a12 where compartida;
  select string_agg(cod::text, ', ' order by cod) into v_txt from _a12 where ns is null or ncp is null or nci is null;
  if v_txt is not null then raise notice 'A12 · 1615: sin la parte que falta tampoco en Cegid (no se tocan): clientes %.', v_txt; end if;
  select string_agg(cod::text, ', ' order by cod) into v_txt from _a12 where ns is not null and ncp is not null and nci is not null and strpos(ns, ncp) > 0;
  if v_txt is not null then raise notice 'A12 · 1615: la calle quedaría con el CP dentro (no se tocan): clientes %.', v_txt; end if;
  delete from _a12 where ns is null or ncp is null or nci is null or strpos(ns, ncp) > 0;

  -- El respaldo.
  insert into public.conta_respaldo_a12_direccion (party_id, company_id, codigo_cliente, caso, habia_fila, fiscal_street, fiscal_postal_code,
                                                   fiscal_city, fiscal_province, ciudad_confirmada_at, ciudad_confirmada_por, lote)
  select a.party_id, v_e, a.cod, a.caso, a.habia_fila, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province,
         f.ciudad_confirmada_at, f.ciudad_confirmada_por, v_lote
    from _a12 a left join public.customer_fiscal f on f.party_id = a.party_id;

  -- La fila de customer_fiscal, si falta (como _conta_cliente_dato_escribir).
  insert into public.customer_fiscal (party_id, account_id) select party_id, v_cuenta from _a12 where not habia_fila on conflict (party_id) do nothing;
  get diagnostics v_filas = row_count;

  -- Cada cambio, apuntado (antes de escribir, para tener el valor de antes tal cual estaba).
  for x in select a.*, f.fiscal_street fs0, f.fiscal_postal_code fcp0, f.fiscal_city fci0, f.fiscal_province fpr0
             from _a12 a join public.customer_fiscal f on f.party_id = a.party_id loop
    v_txt := case x.caso
      when 'vacia'  then 'Decisión de Julio (02/12): la dirección es la de Cegid. La ficha no tenía calle.'
      when 'partes' then 'Decisión de Julio (02/12): la dirección es la de Cegid. La ficha tenía la calle; se completa lo que faltaba.'
      when 'sumied' then 'Decisión de Julio (02/12, opción A): su calle en Cegid no tiene número; se queda la de Sumied, con el código postal y la población de su final en su campo.'
      when 'calle'  then 'Decisión de Julio (02/12): la dirección es la de Cegid. La calle de la ficha llevaba dentro el código postal o la población y en la factura salían repetidos.'
      else 'Decisión de Julio (02/12): la dirección es la de Cegid. La calle de la ficha llevaba dentro otro código postal: era otra dirección.' end;
    if x.ns is distinct from x.fs0 then
      insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
      values (v_cuenta, v_e, x.party_id, 'calle', x.fs0, x.ns, case when x.caso = 'sumied' then 'Sumied' else 'Cegid' end, v_txt, 'elegido', v_lote, null, v_quien);
      v_calle := v_calle + 1;
    end if;
    if x.ncp is distinct from x.fcp0 then
      insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
      values (v_cuenta, v_e, x.party_id, 'cp', x.fcp0, x.ncp, case when x.caso = 'sumied' then 'Sumied' else 'Cegid' end, v_txt, 'elegido', v_lote, null, v_quien);
      v_cp := v_cp + 1;
    end if;
    if x.nci is distinct from x.fci0 then
      insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
      values (v_cuenta, v_e, x.party_id, 'ciudad', x.fci0, x.nci, case when x.caso = 'sumied' then 'Sumied' else 'Cegid' end, v_txt, 'elegido', v_lote, null, v_quien);
      v_ciudad := v_ciudad + 1;
    end if;
    if x.npr is distinct from x.fpr0 and x.npr is not null then
      insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
      values (v_cuenta, v_e, x.party_id, 'provincia', x.fpr0, x.npr, 'Cegid', v_txt, 'elegido', v_lote, null, v_quien);
      v_prov := v_prov + 1;
    end if;
  end loop;

  -- Escribir: cada parte en su campo; la ciudad, confirmada por quien decidió (como «elegido» en «Datos de los clientes»).
  update public.customer_fiscal f
     set fiscal_street = a.ns, fiscal_postal_code = a.ncp,
         fiscal_city = a.nci, fiscal_province = coalesce(a.npr, f.fiscal_province),
         ciudad_confirmada_at = case when a.nci is distinct from f.fiscal_city then now() else f.ciudad_confirmada_at end,
         ciudad_confirmada_por = case when a.nci is distinct from f.fiscal_city then v_quien else f.ciudad_confirmada_por end,
         updated_at = now()
    from _a12 a where f.party_id = a.party_id;

  -- Al acabar: ningún cliente de noviembre sin poder emitir por la dirección teniendo Cegid las tres partes (la regla de
  -- conta_qbo_emitir: NIF, calle, código postal y población no vacíos).
  select count(*), string_agg(t.cliente::text, ', ' order by t.cliente) into v_n, v_txt
    from (select distinct i.cliente from public.conta_cegid_incidencia i where i.company_id = v_e and i.mes = '2026-11' and i.estado = 'mandada') t
    join lateral (select c.party_id from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
                   where c.company_id = v_e and c.codigo_cliente = t.cliente limit 1) cc on true
    left join public.customer_fiscal f on f.party_id = cc.party_id
    join public.conta_cegid_cliente k on k.company_id = v_e and k.codigo = t.cliente
   where (coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '')
     and t.cliente <> v_14 and coalesce(btrim(k.direccion), '') <> '' and coalesce(btrim(k.codigo_postal), '') ~ '^\d{5}$' and coalesce(btrim(k.poblacion), '') <> '';
  if v_n > 0 then raise exception 'A12 · 1615: % clientes de noviembre siguen sin la dirección completa teniéndola en Cegid (%): PARA.', v_n, v_txt; end if;

  -- El 14 no entra en la comprobación de «tiene Cegid»: se mira aparte. Si es de la empresa y está en el respaldo, con la
  -- dirección completa y la calle sin su CP dentro.
  if exists (select 1 from public.conta_respaldo_a12_direccion r join public.customer_fiscal f on f.party_id = r.party_id
              where r.codigo_cliente = v_14 and (coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = ''
                    or coalesce(btrim(f.fiscal_city), '') = '' or strpos(f.fiscal_street, f.fiscal_postal_code) > 0)) then
    raise exception 'A12 · 1615: el cliente 14 no ha quedado con su dirección partida: PARA.';
  end if;

  select count(*) into v_n from public.conta_respaldo_a12_direccion;
  raise notice 'A12 · 1615: % fichas con la dirección de Cegid (% filas nuevas de customer_fiscal); campos: calle %, CP %, población %, provincia %. Por caso: %.',
    v_n, v_filas, v_calle, v_cp, v_ciudad, v_prov,
    (select string_agg(caso || ' ' || n, ', ' order by caso) from (select caso, count(*) n from public.conta_respaldo_a12_direccion group by 1) z);
end $$;
