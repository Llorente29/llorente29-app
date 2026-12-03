-- supabase/migrations/20261209T0200_a20b_cobro_645.sql
--
-- A20b · La transferencia de 100,00 € del 01/11 (mov:20e6a7d0-…) es del cliente de Cegid 645, no del 122: factura nueva al 645
-- con el concepto 00016 y el texto «Trámite de aplazamiento», 100,00 € IVA incluido, igual que su 1/2275 (decisión de QBO del
-- 01/12; Julio, 03/12). Cambio de datos sobre lo que existe. No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda,
-- no emite.
--
-- Hoy el motor del banco lo propone a la ficha del 122 «por confirmar» (el nombre del que paga «se parece, pero no basta») y
-- está en «Pendientes» como «paga_sin_recibo» (dejado el 03/12). Esta tanda:
--   1 · Ata a la ficha que ya existe del 645 (party e17f01b3-…, de la cuenta de QBO, sin ficha de cobro en QBO) el código 645 de
--       Cegid en QBO: la misma función que «Atar» de «Facturar el mes» (_conta_cegid_atar, como «a_mano»). No crea ninguna ficha.
--   2 · El cobro es de esa ficha por decisión de una persona (conta_banco_cobro.decidido_*, lo que guarda «Es otro…»), y queda
--       como lo deja el motor con esa decisión: casado, «Lo confirmó una persona», 100,00 € de cobro, sin recibos. Ya no se
--       propone al 122. Los cobros de GoCardless del 122 (y su ficha) no se tocan.
--   3 · Su decisión de facturar al 645 con el 00016 y «Trámite de aplazamiento», en una línea partida como Cegid (A09): 100,00 €
--       IVA incluido no sale con ninguna base de céntimos al 21 % (82,64 → 99,99; 82,65 → 100,01), así que la línea va con
--       cantidad 1 y precio 82,6446: base 82,64 + IVA 17,36 = 100,00, como lo calcula Cegid (_conta_cifras_como_cegid). Lo mismo
--       que guarda «Repartir a mano» (conta_banco_partir): la decisión (conta_banco_decision) y su línea
--       (conta_banco_decision_linea).
--   4 · Lo saca de «Pendientes» como resuelto en noviembre.
-- Cómo estaba el cobro antes queda en conta_respaldo_a20b, para la vuelta atrás.
--
-- Guarda, antes de escribir nada: el cobro existe en noviembre por 100,00 € por transferencia, propuesto a la ficha del 122, sin
-- decisión de persona ni recibos; no tiene decisión, partes, líneas, línea mandada ni corrección; tiene UN pendiente abierto
-- «paga_sin_recibo» de 100,00 € (el dc064a23-…); la ficha del 645 es de la cuenta de QBO y no tiene ficha de cobro en QBO; el
-- 645 está en lo leído de Cegid y nadie más lo tiene en QBO; el concepto 00016 existe. Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando: lo cobrado no cambia. Para que entre en la emisión falta mandar la línea a Cegid: lo hace
-- Julio en «Facturar el mes» («Añadir 1 cobro a las facturas»), antes de emitir.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11): ids, claves, códigos e importes. Nada en el camino
-- del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0200_a20b_cobro_645.down.sql

create table if not exists public.conta_respaldo_a20b (
  tabla  text not null,
  fila   text not null,
  antes  jsonb not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a20b is
  'A20b · Cómo estaba, antes de la 0200, la fila de conta_banco_cobro del cobro de 100,00 € del 01/11 (mov:20e6a7d0-…): para la vuelta atrás.';
alter table public.conta_respaldo_a20b enable row level security;
revoke all on public.conta_respaldo_a20b from public, anon, authenticated;

do $cobro_nuevo$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (01/12 y 03/12, A20b)';
  v_tanda constant text := '20261209T0200_a20b_cobro_645';
  v_clave constant text := 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  v_mov   constant uuid := '20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  v_pend  constant uuid := 'dc064a23-83c5-488b-8e3f-40a9b30a0208';
  v_p645  constant uuid := 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76';
  v_p122 uuid; v_n int; v_c jsonb;
  v_lineas constant jsonb := '[{"concepto": "00016", "texto": "Trámite de aplazamiento", "cantidad": 1, "precio": 82.6446, "retencion": false}]';
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20b · 0200: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  select party_id into v_p122 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 122;
  if v_p122 is null then raise exception 'A20b · 0200: el 122 no tiene ficha de cobro en QBO: PARA.'; end if;
  if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov and round(b.importe * 100) = 10000
                   and b.fecha = date '2026-11-01' and b.mes = date '2026-11-01' and b.via = 'transferencia' and b.estado = 'por_confirmar'
                   and b.party_id = v_p122 and b.decidido_en is null and b.decidido_party is null and not b.decidido_ninguno) then
    raise exception 'A20b · 0200: el cobro % no está como se midió el 03/12 (noviembre, 100,00 €, transferencia, por confirmar con la ficha del 122, sin decisión de persona): PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_cobro_recibo where company_id = v_e and movement_id = v_mov) then
    raise exception 'A20b · 0200: el cobro % paga recibos de GoCardless: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave)
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave)
     or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave) then
    raise exception 'A20b · 0200: el cobro % ya tiene decisión, partes o líneas: no se pisa. PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)
               and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'A20b · 0200: el cobro % ya tiene una línea mandada: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave like v_clave || '%' and deshecho_at is null) then
    raise exception 'A20b · 0200: el cobro % tiene una corrección: PARA.', v_clave;
  end if;
  if (select count(*) from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null) <> 1
     or not exists (select 1 from public.conta_factura_pendiente where id = v_pend and company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null
                      and tipo = 'paga_sin_recibo' and round(importe * 100) = 10000 and mes = date '2026-11-01') then
    raise exception 'A20b · 0200: el cobro % no tiene UN pendiente abierto «paga_sin_recibo» de 100,00 € (el dc064a23-…) como el 03/12: PARA.', v_clave;
  end if;
  if not exists (select 1 from public.party where id = v_p645 and account_id = v_acc) then
    raise exception 'A20b · 0200: la ficha del 645 (e17f01b3-…) no es de la cuenta de QBO: PARA.';
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p645) then
    raise exception 'A20b · 0200: la ficha del 645 ya tiene ficha de cobro en QBO: PARA.';
  end if;
  if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 645) then
    raise exception 'A20b · 0200: el código 645 ya es de otra ficha en QBO: PARA.';
  end if;
  if not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = 645) then
    raise exception 'A20b · 0200: el cliente 645 no está en lo leído de Cegid: PARA.';
  end if;
  if not exists (select 1 from public.conta_cegid_concepto where company_id = v_e and codigo = '00016') then
    raise exception 'A20b · 0200: el concepto 00016 no está en lo leído de Cegid: PARA.';
  end if;

  -- La línea, como Cegid: 1 × 82,6446 → base 82,64 + IVA 17,36 = 100,00 €, lo cobrado.
  v_c := public._conta_cifras_como_cegid(v_lineas);
  if (v_c->>'total_cent')::bigint <> 10000 or (v_c->>'base_cent')::bigint <> 8264 or (v_c->>'iva_cent')::bigint <> 1736 or coalesce((v_c->>'ret_cent')::bigint, 0) <> 0 then
    raise exception 'A20b · 0200: 1 × 82,6446 no da base 82,64 + IVA 17,36 = 100,00 € (%): PARA.', v_c;
  end if;

  -- El respaldo: la fila del cobro como estaba.
  insert into public.conta_respaldo_a20b (tabla, fila, antes)
  select 'conta_banco_cobro', b.movement_id::text, to_jsonb(b) from public.conta_banco_cobro b where b.movement_id = v_mov;

  -- 1 · La ficha del 645 atada al 645 de Cegid en QBO, como «Atar» a mano.
  perform public._conta_cegid_atar(v_e, v_p645, 645, 'a_mano', v_quien);

  -- 2 · El cobro es de esa ficha (lo decide una persona) y queda como lo deja el motor con esa decisión.
  update public.conta_banco_cobro
     set decidido_party = v_p645, decidido_ninguno = false, decidido_por = null, decidido_nombre = v_quien, decidido_en = now(),
         party_id = v_p645, estado = 'casado', porque = 'Lo confirmó una persona', recargo = 0, cobro = importe
   where company_id = v_e and movement_id = v_mov;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20b · 0200: % cobros cambiados en vez de 1: PARA.', v_n; end if;

  -- 3 · La decisión: factura nueva al 645, 00016, «Trámite de aplazamiento», en su línea como Cegid (como conta_banco_partir).
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
  values (v_e, v_acc, v_clave, 'facturar', '00016', 645, 'Trámite de aplazamiento', null, v_quien,
          jsonb_build_object('tanda', v_tanda, 'que', 'Factura nueva al 645 con el 00016 «Trámite de aplazamiento», como su 1/2275, 100,00 € IVA incluido (QBO, 01/12; Julio, 03/12).'));
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien, cantidad, precio, retencion)
  values (v_e, v_clave, 1, '00016', 'Trámite de aplazamiento', (v_c->'lineas'->0->>'total_cent')::bigint, v_acc, v_quien, 1, 82.6446, false);

  -- 4 · Fuera de «Pendientes»: resuelto en noviembre.
  update public.conta_factura_pendiente set resuelto_por = v_quien, resuelto_por_id = null, resuelto_at = now(), resuelto_mes = date '2026-11-01'
   where id = v_pend and company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20b · 0200: % pendientes resueltos en vez de 1: PARA.', v_n; end if;
  raise notice 'A20b · 0200: la transferencia de 100,00 € del 01/11 es del 645 (ficha atada); factura nueva con el 00016; sale de Pendientes.';
end $cobro_nuevo$;
