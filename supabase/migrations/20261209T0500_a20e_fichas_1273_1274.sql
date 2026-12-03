-- supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
--
-- A20e · Las fichas de los dos clientes que QBO dio de alta en su Cegid el 03/12 (1273 y 1274), para que «Emitir las facturas»
-- de noviembre no pare por ellas. Va DESPUÉS de la A20d (0400), que ata la ficha del 1273 a su código en QBO: sin ella, PARA.
-- Cambio de datos sobre lo que existe. No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
-- conta_qbo_emitir (y conta_qbo_comprobar, que la llama en seco) busca la ficha por el código de Cegid en QBO y PARA si no la
-- hay («El cliente % no tiene ficha en Sumied con ese código») o si le falta el NIF, la calle, el CP o la población («le falta
-- la dirección»). Medido el 03/12 en producción (solo lectura), con la A20d puesta:
--   · el 1273: su ficha (party e9619c04-…, la única de la cuenta con su NIF) tiene la fila de customer_fiscal sin calle, sin
--     CP, sin población y sin provincia;
--   · el 1274: no hay en la cuenta ninguna ficha con su NIF.
-- Esta tanda:
--   1 · El 1273: su dirección, la de su Cegid (calle, CP, población y provincia), como el A15 (0155) con las 14 fichas de QBO:
--       caso «vacia» (la ficha no tenía calle), la ciudad confirmada por quien decide y cada campo apuntado en
--       conta_cliente_dato_cambio (empresa QBO, fuente Cegid, «elegido», un lote). El país ya es ES.
--   2 · El 1274: su ficha, como la da de alta Sumied (party_save_customer, que aquí no se puede llamar porque pide un usuario):
--       party (nombre = el nombre fiscal de Cegid, NIF normalizado con party_nif, origen «manual»), su rol de cliente
--       (party_role «customer») y su customer_fiscal (nombre fiscal, NIF español, ES, ámbito nacional, persona jurídica si el
--       NIF es de sociedad, la dirección de Cegid y su correo de Cegid; el nombre comercial solo si Cegid lo da distinto). Con
--       un id fijo (eef3d40b-…) para que el recuento y la vuelta atrás lo nombren. Su 430 no se crea aquí: la abre la
--       emisión, como con todos los clientes de QBO (_conta_cobro_cuenta_cliente).
--   3 · La ficha del 1274, atada al 1274 en QBO como «Atar» a mano (_conta_cegid_atar, «a_mano»).
--   4 · El cobro de 338,80 € del 16/11 (mov:1d892b74-…), que Julio decidió facturar al 1274 en 2 líneas, es de esa ficha por
--       decisión de una persona (conta_banco_cobro.decidido_*, lo que guarda «Es otro…»), y queda como lo deja el motor con esa
--       decisión: casado, «Lo confirmó una persona», 338,80 € de cobro, sin recibos. La decisión y sus líneas no se tocan.
--   5 · El nombre del destinatario de la factura (conta_venta_guardar usa coalesce(customer_fiscal.legal_name, party.name)) es
--       el nombre fiscal de su Cegid (la regla de QBO, 24/11: los datos del destinatario son los del ERP): customer_fiscal.legal_name
--       del 1273 y del 542 (party 69d555fa-…, que lleva un nombre comercial antiguo con el MISMO NIF), apuntado como «nombre» en
--       conta_cliente_dato_cambio. party.name no se toca. El del 1274 ya lo pone el alta. Ningún otro cliente se toca (las
--       diferencias de forma de los demás van aparte).
-- El cobro de 629,20 € del 1273 ya lo deja la A20d de su ficha: no se toca.
--
-- Guarda, antes de escribir nada: la A20d puesta (la ficha del 1273 atada al 1273 en QBO, y nadie más con el 1273); su NIF es
-- el del 1273 de Cegid; su fila de customer_fiscal sin calle, CP, población ni provincia; el 1273 y el 1274 de Cegid con NIF,
-- nombre fiscal, calle con número, CP válido (cinco cifras de una provincia) que no está dentro de la calle y población; ninguna
-- ficha de la cuenta con el NIF del 1274, ni con el id fijo; nadie con el 1274 en QBO; el cobro de 338,80 € como se midió (16/11,
-- traspaso, «sin cliente», sin ficha, sin decisión de persona ni recibos) con la decisión de Julio (facturar al 1274, en 2
-- líneas que dan 338,80 € como Cegid), sin corrección ni pendiente abierto, y sus líneas en Cegid, si las hay, las del 1274 de
-- noviembre sin retirar ni facturar por 338,80 € (se mandaron el 03/12 a las 15:15, después de medir); el nombre fiscal del 1273 aún distinto
-- del de Cegid; la ficha 69d555fa-… de la cuenta, atada al 542 en QBO (y nadie más con el 542), con el NIF del 542 de Cegid, su
-- fila de customer_fiscal y un legal_name distinto del nombre fiscal de Cegid. Si algo no es así, PARA sin tocar nada.
-- Al acabar, comprueba lo mismo que mira conta_qbo_emitir de la ficha de cada uno (por el código, en la cuenta, con NIF, calle,
-- CP y población) y que su NIF es el de Cegid: si no, PARA.
-- Cómo estaban la fila del 1273 y el cobro queda en conta_respaldo_a20e, para la vuelta atrás.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF, nombres ni direcciones (T11): ids, claves, códigos e importes; todo se
-- copia y se compara en SQL desde conta_cegid_cliente. Nada en el camino del pedido.
--
-- destruye: update sobre customer_fiscal (la dirección del 1273 y el nombre fiscal del 1273 y del 542) y sobre conta_banco_cobro; insert en party, party_role,
-- customer_fiscal, conta_cobro_cliente, conta_cegid_atado y conta_cliente_dato_cambio. Por eso pide autorizo.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0500_a20e_fichas_1273_1274.down.sql

create table if not exists public.conta_respaldo_a20e (
  tabla  text not null,
  fila   text not null,
  antes  jsonb not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a20e is
  'A20e · Cómo estaban, antes de la 0500, la fila de customer_fiscal de la ficha del 1273 y el cobro de 338,80 € del 16/11; y la ficha que crea para el 1274 y el lote de sus apuntes: para la vuelta atrás.';
alter table public.conta_respaldo_a20e enable row level security;
revoke all on public.conta_respaldo_a20e from public, anon, authenticated;

do $fichas$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (03/12, A20e)';
  v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
  v_p1274 constant uuid := 'eef3d40b-c1c2-4573-b426-556ab0ddf536';
  v_p542  constant uuid := '69d555fa-a0b3-4858-86f8-9c485c15713d';
  v_clave constant text := 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  v_mov   constant uuid := '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  v_lote  constant uuid := gen_random_uuid();
  v_porque constant text := 'Decisión de Julio (03/12): la dirección es la de Cegid. La ficha no tenía calle.';
  k3 public.conta_cegid_cliente; k4 public.conta_cegid_cliente; k5 public.conta_cegid_cliente; f public.customer_fiscal; f5 public.customer_fiscal;
  v_c jsonb; v_n int; v_cp3 text; v_cp4 text; v_nif4 text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20e · 0500: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  if exists (select 1 from public.conta_respaldo_a20e) then
    raise exception 'A20e · 0500: el respaldo ya tiene filas (¿ya aplicada?): PARA.';
  end if;
  -- La A20d, puesta: la ficha del 1273 atada al 1273 en QBO, y nadie más con ese código.
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p1273 and codigo_cliente = 1273)
     or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 1273 and party_id <> v_p1273) then
    raise exception 'A20e · 0500: la ficha e9619c04-… no está atada al 1273 en QBO (o el 1273 es de otra ficha): primero el real de la A20d (0400). PARA.';
  end if;
  -- Lo leído de Cegid, de los dos: NIF, nombre fiscal, calle con número, CP válido que no está en la calle, población.
  select * into k3 from public.conta_cegid_cliente where company_id = v_e and codigo = 1273;
  select * into k4 from public.conta_cegid_cliente where company_id = v_e and codigo = 1274;
  if k3.codigo is null or k4.codigo is null then
    raise exception 'A20e · 0500: el 1273 o el 1274 no están en lo leído del Cegid de QBO: PARA.';
  end if;
  v_cp3 := btrim(k3.codigo_postal); v_cp4 := btrim(k4.codigo_postal); v_nif4 := public.party_nif(k4.nif);
  if public.party_nif(k3.nif) is null or v_nif4 is null or coalesce(btrim(k4.nombre_fiscal), '') = ''
     or coalesce(btrim(k3.direccion), '') !~ '\d' or coalesce(btrim(k4.direccion), '') !~ '\d'
     or coalesce(v_cp3, '') !~ '^\d{5}$' or coalesce(v_cp4, '') !~ '^\d{5}$'
     or not exists (select 1 from public.conta_provincia_cp z where z.prefijo = left(v_cp3, 2))
     or not exists (select 1 from public.conta_provincia_cp z where z.prefijo = left(v_cp4, 2))
     or strpos(k3.direccion, v_cp3) > 0 or strpos(k4.direccion, v_cp4) > 0
     or coalesce(btrim(k3.poblacion), '') = '' or coalesce(btrim(k4.poblacion), '') = '' then
    raise exception 'A20e · 0500: el 1273 o el 1274 de Cegid no traen NIF, nombre fiscal, calle con número, CP válido fuera de la calle y población: PARA.';
  end if;
  -- El 1273: su ficha es de la cuenta, con el NIF de Cegid, y su fila de customer_fiscal sin dirección (como el 03/12).
  if not exists (select 1 from public.party p where p.id = v_p1273 and p.account_id = v_acc and p.tax_id = public.party_nif(k3.nif)) then
    raise exception 'A20e · 0500: la ficha e9619c04-… no es de la cuenta de QBO o su NIF no es el del 1273 de Cegid: PARA.';
  end if;
  select * into f from public.customer_fiscal where party_id = v_p1273;
  if f.party_id is null or f.account_id <> v_acc
     or coalesce(btrim(f.fiscal_street), '') <> '' or coalesce(btrim(f.fiscal_postal_code), '') <> ''
     or coalesce(btrim(f.fiscal_city), '') <> '' or coalesce(btrim(f.fiscal_province), '') <> '' then
    raise exception 'A20e · 0500: la ficha del 1273 no tiene su fila de customer_fiscal sin dirección, como el 03/12: no se pisa. PARA.';
  end if;
  -- El 1274: ninguna ficha de la cuenta con su NIF, ni con el id que se le da; nadie con el 1274 en QBO.
  if exists (select 1 from public.party where account_id = v_acc and tax_id = v_nif4) then
    raise exception 'A20e · 0500: ya hay una ficha de la cuenta con el NIF del 1274: no se da de alta otra. PARA.';
  end if;
  if exists (select 1 from public.party where id = v_p1274) then
    raise exception 'A20e · 0500: el id eef3d40b-… ya existe: PARA.';
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 1274) then
    raise exception 'A20e · 0500: el código 1274 ya es de una ficha en QBO: PARA.';
  end if;
  -- El 1273: su nombre fiscal, todavía distinto del de Cegid (como el 03/12).
  if f.legal_name is not distinct from btrim(k3.nombre_fiscal) or coalesce(btrim(k3.nombre_fiscal), '') = '' then
    raise exception 'A20e · 0500: el nombre fiscal de la ficha del 1273 ya es el de Cegid, o Cegid no lo da (el 03/12 eran distintos): PARA.';
  end if;
  -- El 542: su ficha, de la cuenta, atada al 542 en QBO, con el NIF del 542 de Cegid y un nombre fiscal distinto del de Cegid.
  select * into k5 from public.conta_cegid_cliente where company_id = v_e and codigo = 542;
  if k5.codigo is null or coalesce(btrim(k5.nombre_fiscal), '') = '' or public.party_nif(k5.nif) is null then
    raise exception 'A20e · 0500: el 542 no está en lo leído del Cegid de QBO con NIF y nombre fiscal: PARA.';
  end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p542 and codigo_cliente = 542)
     or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 542 and party_id <> v_p542) then
    raise exception 'A20e · 0500: la ficha 69d555fa-… no está atada al 542 en QBO (o el 542 es de otra ficha): PARA.';
  end if;
  if not exists (select 1 from public.party p where p.id = v_p542 and p.account_id = v_acc and p.tax_id = public.party_nif(k5.nif)) then
    raise exception 'A20e · 0500: la ficha 69d555fa-… no es de la cuenta de QBO o su NIF no es el del 542 de Cegid: PARA.';
  end if;
  select * into f5 from public.customer_fiscal where party_id = v_p542;
  if f5.party_id is null or f5.account_id <> v_acc or f5.legal_name is not distinct from btrim(k5.nombre_fiscal) then
    raise exception 'A20e · 0500: la ficha del 542 no tiene su fila de customer_fiscal con un nombre fiscal distinto del de Cegid, como el 03/12: PARA.';
  end if;
  -- El cobro de 338,80 € del 16/11, como se midió el 03/12, y la decisión de Julio con sus 2 líneas.
  if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov and round(b.importe * 100) = 33880
                   and b.fecha = date '2026-11-16' and b.mes = date '2026-11-01' and b.via = 'traspaso' and b.estado = 'sin_cliente'
                   and b.party_id is null and b.decidido_en is null and b.decidido_party is null and not b.decidido_ninguno) then
    raise exception 'A20e · 0500: el cobro % no está como se midió el 03/12 (noviembre, 338,80 €, traspaso, sin cliente, sin ficha ni decisión de persona): PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_cobro_recibo where company_id = v_e and movement_id = v_mov) then
    raise exception 'A20e · 0500: el cobro % paga recibos de GoCardless: PARA.', v_clave;
  end if;
  if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave and decision = 'facturar' and cliente = 1274 and factura is null)
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave)
     or (select count(*) || '/' || coalesce(sum(cent), 0) from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave) <> '2/33880' then
    raise exception 'A20e · 0500: la decisión del cobro % no es la de Julio del 03/12 (facturar al 1274 en 2 líneas, 338,80 €): PARA.', v_clave;
  end if;
  select public._conta_cifras_como_cegid(jsonb_agg(jsonb_build_object('concepto', concepto, 'texto', texto, 'cantidad', cantidad, 'precio', precio, 'retencion', retencion) order by n))
    into v_c from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave;
  if (v_c->>'total_cent')::bigint <> 33880 then
    raise exception 'A20e · 0500: las líneas del 1274 no dan 338,80 € como Cegid (%): PARA.', v_c;
  end if;
  -- Sus líneas en Cegid: el 03/12 a las 15:15 (Madrid), después de medir, se mandaron con «Añadir los cobros a las facturas»
  -- (2 líneas al 1274, 169,40 € cada una). Valen así: todas del 1274, de noviembre, mandadas (ni mandándose, ni retiradas, ni
  -- facturadas) y sumando lo cobrado; o ninguna. La 0500 no las toca: la emisión las lee por el cliente, no por la ficha del cobro.
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and estado in ('mandando', 'mandada', 'facturada')
               and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)
               and (estado <> 'mandada' or cliente <> 1274 or mes <> '2026-11' or retirada_at is not null))
     or coalesce((select sum(round(total * 100)) from public.conta_cegid_incidencia where company_id = v_e and estado = 'mandada'
                    and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)), 33880) <> 33880 then
    raise exception 'A20e · 0500: las líneas mandadas a Cegid del cobro % no son las del 1274 de noviembre, sin retirar, por 338,80 €: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave like v_clave || '%' and deshecho_at is null) then
    raise exception 'A20e · 0500: el cobro % tiene una corrección: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null) then
    raise exception 'A20e · 0500: el cobro % tiene un pendiente abierto (el 03/12 estaban resueltos): PARA.', v_clave;
  end if;

  -- El respaldo: la fila del 1273 y el cobro, como estaban; la ficha que se crea y el lote de los apuntes.
  insert into public.conta_respaldo_a20e (tabla, fila, antes)
  select 'customer_fiscal', v_p1273::text, to_jsonb(f)
  union all
  select 'customer_fiscal', v_p542::text, to_jsonb(f5)
  union all
  select 'conta_banco_cobro', b.movement_id::text, to_jsonb(b) from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov
  union all
  select 'party', v_p1274::text, jsonb_build_object('nueva', true)
  union all
  select 'lote', v_lote::text, jsonb_build_object('quien', v_quien);

  -- 1 · El 1273: la dirección de Cegid, cada campo apuntado (antes de escribir, con el valor de antes) y escrito.
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  select v_acc, v_e, v_p1273, x.campo, x.antes, x.nuevo, 'Cegid', v_porque, 'elegido', v_lote, null, v_quien
    from (values ('nombre', f.legal_name, btrim(k3.nombre_fiscal)), ('calle', f.fiscal_street, btrim(k3.direccion)), ('cp', f.fiscal_postal_code, v_cp3),
                 ('ciudad', f.fiscal_city, btrim(k3.poblacion)), ('provincia', f.fiscal_province, nullif(btrim(k3.provincia), ''))) x(campo, antes, nuevo)
   where x.nuevo is not null and x.nuevo is distinct from x.antes;
  update public.customer_fiscal
     set legal_name = btrim(k3.nombre_fiscal), fiscal_street = btrim(k3.direccion), fiscal_postal_code = v_cp3, fiscal_city = btrim(k3.poblacion),
         fiscal_province = coalesce(nullif(btrim(k3.provincia), ''), fiscal_province),
         ciudad_confirmada_at = now(), ciudad_confirmada_por = v_quien, updated_at = now()
   where party_id = v_p1273;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20e · 0500: % filas de customer_fiscal cambiadas en vez de 1: PARA.', v_n; end if;

  -- 5 · El 542: el nombre fiscal de Cegid en customer_fiscal (el nombre de la factura); party.name no se toca.
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  values (v_acc, v_e, v_p542, 'nombre', f5.legal_name, btrim(k5.nombre_fiscal), 'Cegid',
          'Decisión de QBO (24/11): los datos del destinatario son los de Cegid. La ficha llevaba un nombre comercial antiguo.', 'elegido', v_lote, null, v_quien);
  update public.customer_fiscal set legal_name = btrim(k5.nombre_fiscal), updated_at = now() where party_id = v_p542;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20e · 0500: % filas de customer_fiscal del 542 cambiadas en vez de 1: PARA.', v_n; end if;

  -- 2 · El 1274: su ficha, como la da de alta Sumied (party_save_customer), con lo de su Cegid.
  insert into public.party (id, account_id, name, tax_id, source, created_by, created_by_name)
  values (v_p1274, v_acc, btrim(k4.nombre_fiscal), v_nif4, 'manual', null, v_quien);
  insert into public.party_role (account_id, party_id, role, created_by) values (v_acc, v_p1274, 'customer', null);
  insert into public.customer_fiscal (party_id, account_id, legal_name, tax_id_type, country_code, entity_kind, operation_scope,
                                      fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, email, trade_name)
  values (v_p1274, v_acc, btrim(k4.nombre_fiscal), 'nif_es', 'ES',
          case when v_nif4 ~ '^[ABCDEFGHJNPQRSUVW]' then 'company' end, 'domestic',
          btrim(k4.direccion), v_cp4, btrim(k4.poblacion), nullif(btrim(k4.provincia), ''), nullif(btrim(k4.email), ''),
          case when upper(btrim(k4.nombre_comercial)) is distinct from upper(btrim(k4.nombre_fiscal)) then nullif(btrim(k4.nombre_comercial), '') end);

  -- 3 · Atada al 1274 en QBO, como «Atar» a mano.
  perform public._conta_cegid_atar(v_e, v_p1274, 1274, 'a_mano', v_quien);

  -- 4 · El cobro es de esa ficha (lo decide una persona) y queda como lo deja el motor con esa decisión.
  update public.conta_banco_cobro b
     set decidido_party = v_p1274, decidido_ninguno = false, decidido_por = null, decidido_nombre = v_quien, decidido_en = now(),
         party_id = v_p1274, estado = 'casado', porque = 'Lo confirmó una persona', recargo = 0, cobro = b.importe
   where b.company_id = v_e and b.movement_id = v_mov;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20e · 0500: % cobros cambiados en vez de 1: PARA.', v_n; end if;

  -- Al acabar: lo que mira conta_qbo_emitir de la ficha de cada uno (por el código, en la cuenta: NIF, calle, CP y población),
  -- y que su NIF es el de su Cegid.
  select count(*) into v_n
    from (values (1273, public.party_nif(k3.nif)), (1274, v_nif4)) x(cod, nif)
    join lateral (select p.id from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_acc
                   where c.company_id = v_e and c.codigo_cliente = x.cod) q on true
    join public.party p on p.id = q.id
    join public.customer_fiscal cf on cf.party_id = p.id
   where coalesce(btrim(p.tax_id), '') <> '' and p.tax_id = x.nif
     and coalesce(btrim(cf.fiscal_street), '') <> '' and coalesce(btrim(cf.fiscal_postal_code), '') <> '' and coalesce(btrim(cf.fiscal_city), '') <> '';
  if v_n <> 2 then raise exception 'A20e · 0500: después, % de las 2 fichas (1273 y 1274) pasan lo que mira la emisión: PARA.', v_n; end if;
  -- Y el nombre de la factura de los tres (coalesce(legal_name, name), como conta_venta_guardar) es el nombre fiscal de Cegid.
  select count(*) into v_n
    from (values (542, v_p542), (1273, v_p1273), (1274, v_p1274)) x(cod, pid)
    join public.party p on p.id = x.pid join public.customer_fiscal cf on cf.party_id = p.id
    join public.conta_cegid_cliente k on k.company_id = v_e and k.codigo = x.cod
   where coalesce(cf.legal_name, p.name) = btrim(k.nombre_fiscal) and p.tax_id = public.party_nif(k.nif);
  if v_n <> 3 then raise exception 'A20e · 0500: después, % de las 3 fichas (542, 1273 y 1274) llevan en la factura el nombre fiscal de Cegid: PARA.', v_n; end if;

  raise notice 'A20e · 0500: el 542 y el 1273, con el nombre fiscal de Cegid; la ficha del 1273, con la dirección de Cegid (% campos apuntados en total); la del 1274, dada de alta y atada; el cobro de 338,80 € del 16/11, de su ficha.',
    (select count(*) from public.conta_cliente_dato_cambio where lote = v_lote);
end $fichas$;
