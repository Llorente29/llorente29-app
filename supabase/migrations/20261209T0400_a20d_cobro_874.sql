-- supabase/migrations/20261209T0400_a20d_cobro_874.sql
--
-- A20d · El traspaso de 86,80 € del 29/11 (mov:b400ea61-…) se factura al cliente de Cegid 874 con el concepto 00010: lo decidió
-- Julio en «Facturar el mes» el 03/12 (conta_banco_decision, y su pendiente resuelto). Pero 86,80 € IVA incluido no sale con
-- ninguna base de céntimos al 21 % (71,73 → 86,79; 71,74 → 86,81), así que el plan del banco PARA con ese cobro y «Facturar el
-- mes» lo enseña como «Sin cliente» con una diferencia de 86,80 €. Cambio de datos sobre lo que existe. No habla con Cegid, ni
-- con GoCardless, ni con Bitrix24; no manda, no emite.
--
-- Esta tanda, como el A20b (0200):
--   1 · La decisión de Julio queda con su línea partida como Cegid (A09), lo mismo que guarda «Repartir a mano»
--       (conta_banco_partir): 1 × 71,7355, concepto 00010, «Servicios contables mes de octubre 2026»: base 71,74 + IVA 15,06 =
--       86,80, como lo calcula Cegid (_conta_cifras_como_cegid). La decisión (cliente 874, 00010, facturar) no cambia: se le
--       pone el texto de su línea, como hace conta_banco_partir, y en «antes» cómo estaba y la tanda.
--   2 · El 874 no tiene ficha de cobro en QBO, y «Emitir las facturas» (conta_qbo_emitir) busca la ficha por el código: sin
--       ella, «El cliente 874 no tiene ficha en Sumied con ese código: no se emite». Se ata la ficha que ya existe con el NIF del
--       874 de Cegid (party 0923e5ab-…, de la cuenta de QBO, con ficha de cobro solo en la otra empresa) al 874 en QBO: la misma
--       función que «Atar» (_conta_cegid_atar, «a mano»). No crea ninguna ficha.
--   3 · El cobro es de esa ficha por decisión de una persona (conta_banco_cobro.decidido_*, lo que guarda «Es otro…»), y queda
--       como lo deja el motor con esa decisión: casado, «Lo confirmó una persona», 86,80 € de cobro, sin recibos.
--   4 · Lo mismo para el cobro de 629,20 € del 28/11 (mov:11f66ee7-…), que Julio decidió facturar al 1273 (con sus 4 líneas,
--       que no se tocan): el 1273 tampoco tiene ficha con su código en QBO, así que tampoco se emitiría. Su ficha (la única de
--       la cuenta con el NIF del 1273 de Cegid, party e9619c04-…) ya tiene ficha de cobro en QBO, sin código: se ata al 1273 y
--       el cobro queda de esa ficha por decisión de una persona.
-- Los cobros del 723 (15,00 €) y del 726 (96,80 €) no se tocan: sus códigos ya están en una ficha de QBO, que es lo que buscan
-- la relación del mes (el nombre) y la emisión (la ficha por el código); el party del cobro no lo lee ninguna de las dos.
-- Cómo estaban los dos cobros, la decisión del 874 y la ficha de cobro del 1273 queda en conta_respaldo_a20d, para la vuelta
-- atrás.
--
-- Guarda, antes de escribir nada: los dos cobros existen en noviembre (86,80 € por traspaso y 629,20 € por transferencia), «sin
-- cliente», sin ficha, sin decisión de persona ni recibos; sus decisiones son las de Julio (874 · 00010 sin texto, sin «antes»,
-- sin partes ni líneas; 1273 con sus 4 líneas, que dan 629,20 €); no tienen línea mandada, corrección ni pendiente abierto; las
-- dos fichas son de la cuenta de QBO y su NIF es el del cliente de Cegid; la del 874 sin ficha de cobro en QBO; la del 1273 con
-- ficha de cobro en QBO sin código; nadie más tiene el 874 ni el 1273 en QBO; el concepto 00010 existe. Si algo no es así, PARA
-- sin tocar nada.
-- La relación del mes sigue cuadrando: lo cobrado no cambia. Con la línea, el plan del banco saca el cobro del 874 como listo:
-- entra en «Añadir 7 cobros a las facturas» (1.566,60 €) y sale de la diferencia. Lo manda Julio, antes de emitir.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11): ids, claves, códigos e importes; los NIF se
-- comparan en SQL. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0400_a20d_cobro_874.down.sql

create table if not exists public.conta_respaldo_a20d (
  tabla  text not null,
  fila   text not null,
  antes  jsonb not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a20d is
  'A20d · Cómo estaban, antes de la 0400, los cobros de 86,80 € del 29/11 y 629,20 € del 28/11, la decisión del primero y la ficha de cobro en QBO de la ficha del 1273: para la vuelta atrás.';
alter table public.conta_respaldo_a20d enable row level security;
revoke all on public.conta_respaldo_a20d from public, anon, authenticated;

do $cobro_partido$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (03/12, A20d)';
  v_tanda constant text := '20261209T0400_a20d_cobro_874';
  v_clave constant text := 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0';
  v_mov   constant uuid := 'b400ea61-00ca-461a-ad6e-9e58d135f4a0';
  v_p874  constant uuid := '0923e5ab-c247-4ed9-9318-dc7e1d68e6f1';
  v_cl2   constant text := 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089';
  v_mov2  constant uuid := '11f66ee7-a01f-481f-8aae-63c772d1c089';
  v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
  v_texto constant text := 'Servicios contables mes de octubre 2026';
  v_n int; v_c jsonb; v_c2 jsonb;
  v_lineas constant jsonb := '[{"concepto": "00010", "texto": "Servicios contables mes de octubre 2026", "cantidad": 1, "precio": 71.7355, "retencion": false}]';
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20d · 0400: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  -- Los dos cobros: como se midieron el 03/12.
  if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov and round(b.importe * 100) = 8680
                   and b.fecha = date '2026-11-29' and b.mes = date '2026-11-01' and b.via = 'traspaso' and b.estado = 'sin_cliente'
                   and b.party_id is null and b.decidido_en is null and b.decidido_party is null and not b.decidido_ninguno) then
    raise exception 'A20d · 0400: el cobro % no está como se midió el 03/12 (noviembre, 86,80 €, traspaso, sin cliente, sin ficha ni decisión de persona): PARA.', v_clave;
  end if;
  if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov2 and round(b.importe * 100) = 62920
                   and b.fecha = date '2026-11-28' and b.mes = date '2026-11-01' and b.via = 'transferencia' and b.estado = 'sin_cliente'
                   and b.party_id is null and b.decidido_en is null and b.decidido_party is null and not b.decidido_ninguno) then
    raise exception 'A20d · 0400: el cobro % no está como se midió el 03/12 (noviembre, 629,20 €, transferencia, sin cliente, sin ficha ni decisión de persona): PARA.', v_cl2;
  end if;
  if exists (select 1 from public.conta_banco_cobro_recibo where company_id = v_e and movement_id in (v_mov, v_mov2)) then
    raise exception 'A20d · 0400: alguno de los dos cobros paga recibos de GoCardless: PARA.';
  end if;
  -- Sus decisiones: las de Julio.
  if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave and decision = 'facturar' and cliente = 874
                   and concepto = '00010' and texto is null and factura is null and antes is null) then
    raise exception 'A20d · 0400: la decisión del cobro % no es la de Julio del 03/12 (facturar al 874 con el 00010, sin texto): PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave in (v_clave, v_cl2))
     or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave) then
    raise exception 'A20d · 0400: el cobro % ya tiene líneas, o alguno de los dos tiene partes: no se pisa. PARA.', v_clave;
  end if;
  if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_cl2 and decision = 'facturar' and cliente = 1273 and factura is null)
     or (select count(*) || '/' || coalesce(sum(cent), 0) from public.conta_banco_decision_linea where company_id = v_e and clave = v_cl2) <> '4/62920' then
    raise exception 'A20d · 0400: la decisión del cobro % no es la de Julio del 03/12 (facturar al 1273 en 4 líneas, 629,20 €): PARA.', v_cl2;
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and estado in ('mandando', 'mandada', 'facturada')
               and (origen_clave in (v_clave, v_cl2) or gc_cobro_id like v_clave || '%' or gc_cobro_id like v_cl2 || '%' or movement_id in (v_mov, v_mov2))) then
    raise exception 'A20d · 0400: alguno de los dos cobros ya tiene una línea mandada: PARA.';
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and (clave like v_clave || '%' or clave like v_cl2 || '%') and deshecho_at is null) then
    raise exception 'A20d · 0400: alguno de los dos cobros tiene una corrección: PARA.';
  end if;
  if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave in (v_clave, v_cl2) and deshecho_at is null and resuelto_at is null) then
    raise exception 'A20d · 0400: alguno de los dos cobros tiene un pendiente abierto (el 03/12 los dos estaban resueltos): PARA.';
  end if;
  -- Las dos fichas: de la cuenta de QBO y con el NIF de su cliente de Cegid (comparado aquí, sin escribirlo).
  if not exists (select 1 from public.party p join public.conta_cegid_cliente g on g.company_id = v_e and g.codigo = 874
                  where p.id = v_p874 and p.account_id = v_acc and coalesce(btrim(g.nif), '') <> ''
                    and upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(g.nif, '[^A-Za-z0-9]', '', 'g'))) then
    raise exception 'A20d · 0400: la ficha 0923e5ab-… no es de la cuenta de QBO o su NIF no es el del 874 de Cegid: PARA.';
  end if;
  if not exists (select 1 from public.party p join public.conta_cegid_cliente g on g.company_id = v_e and g.codigo = 1273
                  where p.id = v_p1273 and p.account_id = v_acc and coalesce(btrim(g.nif), '') <> ''
                    and upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(g.nif, '[^A-Za-z0-9]', '', 'g'))) then
    raise exception 'A20d · 0400: la ficha e9619c04-… no es de la cuenta de QBO o su NIF no es el del 1273 de Cegid: PARA.';
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p874) then
    raise exception 'A20d · 0400: la ficha del 874 ya tiene ficha de cobro en QBO: PARA.';
  end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p1273 and codigo_cliente is null) then
    raise exception 'A20d · 0400: la ficha del 1273 no tiene ficha de cobro en QBO sin código, como el 03/12: PARA.';
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente in (874, 1273)) then
    raise exception 'A20d · 0400: el código 874 o el 1273 ya es de una ficha en QBO: PARA.';
  end if;
  if not exists (select 1 from public.conta_cegid_concepto where company_id = v_e and codigo = '00010') then
    raise exception 'A20d · 0400: el concepto 00010 no está en lo leído de Cegid: PARA.';
  end if;

  -- La línea, como Cegid: 1 × 71,7355 → base 71,74 + IVA 15,06 = 86,80 €, lo cobrado.
  v_c := public._conta_cifras_como_cegid(v_lineas);
  if (v_c->>'total_cent')::bigint <> 8680 or (v_c->>'base_cent')::bigint <> 7174 or (v_c->>'iva_cent')::bigint <> 1506 or coalesce((v_c->>'ret_cent')::bigint, 0) <> 0 then
    raise exception 'A20d · 0400: 1 × 71,7355 no da base 71,74 + IVA 15,06 = 86,80 € (%): PARA.', v_c;
  end if;
  -- Y las 4 líneas del 1273, que no se tocan, dan lo cobrado.
  select public._conta_cifras_como_cegid(jsonb_agg(jsonb_build_object('concepto', concepto, 'texto', texto, 'cantidad', cantidad, 'precio', precio, 'retencion', retencion) order by n))
    into v_c2 from public.conta_banco_decision_linea where company_id = v_e and clave = v_cl2;
  if (v_c2->>'total_cent')::bigint <> 62920 then
    raise exception 'A20d · 0400: las líneas del 1273 no dan 629,20 € (%): PARA.', v_c2;
  end if;

  -- El respaldo: los dos cobros, la decisión del 874 y la ficha de cobro del 1273 en QBO, como estaban.
  insert into public.conta_respaldo_a20d (tabla, fila, antes)
  select 'conta_banco_cobro', b.movement_id::text, to_jsonb(b) from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id in (v_mov, v_mov2)
  union all
  select 'conta_banco_decision', d.clave, to_jsonb(d) from public.conta_banco_decision d where d.company_id = v_e and d.clave = v_clave
  union all
  select 'conta_cobro_cliente', c.party_id::text, to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = v_p1273;

  -- 1 · La línea de la decisión del 874, como «Repartir a mano»; la decisión, con el texto de su línea y cómo estaba.
  update public.conta_banco_decision d
     set texto = v_texto,
         antes = jsonb_build_object('tanda', v_tanda, 'que', 'Línea partida como Cegid: 1 × 71,7355 = 86,80 € (A20d).', 'decision', to_jsonb(d) - 'company_id' - 'account_id' - 'clave')
   where d.company_id = v_e and d.clave = v_clave;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20d · 0400: % decisiones cambiadas en vez de 1: PARA.', v_n; end if;
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien, cantidad, precio, retencion)
  values (v_e, v_clave, 1, '00010', v_texto, (v_c->'lineas'->0->>'total_cent')::bigint, v_acc, v_quien, 1, 71.7355, false);

  -- 2 · Las dos fichas atadas a su código de Cegid en QBO, como «Atar» a mano.
  perform public._conta_cegid_atar(v_e, v_p874, 874, 'a_mano', v_quien);
  perform public._conta_cegid_atar(v_e, v_p1273, 1273, 'a_mano', v_quien);

  -- 3 y 4 · Cada cobro es de su ficha (lo decide una persona) y queda como lo deja el motor con esa decisión.
  update public.conta_banco_cobro b
     set decidido_party = x.party, decidido_ninguno = false, decidido_por = null, decidido_nombre = v_quien, decidido_en = now(),
         party_id = x.party, estado = 'casado', porque = 'Lo confirmó una persona', recargo = 0, cobro = b.importe
    from (values (v_mov, v_p874), (v_mov2, v_p1273)) x(mov, party)
   where b.company_id = v_e and b.movement_id = x.mov;
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'A20d · 0400: % cobros cambiados en vez de 2: PARA.', v_n; end if;
  raise notice 'A20d · 0400: el cobro de 86,80 € del 29/11, al 874 en 1 × 71,7355 (00010); las fichas del 874 y del 1273, atadas; los dos cobros, de su ficha.';
end $cobro_partido$;
