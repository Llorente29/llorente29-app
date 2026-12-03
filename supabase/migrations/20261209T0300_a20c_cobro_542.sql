-- supabase/migrations/20261209T0300_a20c_cobro_542.sql
--
-- A20c · La transferencia de 300,00 € del 26/11 (mov:60bdbe36-…) es del cliente de Cegid 542 y NO paga la 1/2500 (pagada el
-- 29/09): son 300,00 € a cuenta de una deuda de 605,00 € (gestoría de junio a septiembre y una gestión laboral). Se factura en
-- noviembre lo cobrado: factura nueva al 542, serie 1, una línea con el concepto 00001 y el texto «Servicios contables
-- junio-septiembre 2026 · pago a cuenta», 300,00 € IVA incluido (decisión de QBO, 03/12; Julio, 03/12). Cambio de datos sobre lo
-- que existe. No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
-- Hoy el motor del banco lo deja «sin cliente» (el concepto no dice quién paga) y está en «Pendientes» como «paga_factura_antes»
-- (dejado el 03/12). Esta tanda:
--   1 · El cobro es de la ficha del 542 (party 69d555fa-…, la que ya tiene la ficha de cobro del 542 en QBO) por decisión de una
--       persona (conta_banco_cobro.decidido_*, lo que guarda «Es otro…»), y queda como lo deja el motor con esa decisión: casado,
--       «Lo confirmó una persona», 300,00 € de cobro, sin recibos (el 542 no tiene recibos devueltos ni fallidos que pagar). No
--       se ata ninguna ficha: la del 542 ya lo está.
--   2 · Su decisión de facturar al 542 con el 00001 y ese texto (conta_banco_decision), como la deja la pantalla sin repartir:
--       300,00 € IVA incluido SÍ sale con una base de céntimos al 21 % (247,93 + IVA 52,07 = 300,00; 247,93 × 1,21 = 299,9953),
--       así que no hace falta línea partida (A09): el plan del banco saca UNA línea de base 247,93. Se comprueba con el mismo
--       cálculo de la base (_conta_cifras_como_cegid, 1 × 247,93 = 300,00).
--   3 · Lo saca de «Pendientes» como resuelto en noviembre.
-- Cómo estaba el cobro antes queda en conta_respaldo_a20c, para la vuelta atrás.
--
-- Guarda, antes de escribir nada: el cobro existe en noviembre por 300,00 € por transferencia, «sin cliente», sin ficha, sin
-- decisión de persona ni recibos; no tiene decisión, partes, líneas, línea mandada ni corrección; tiene UN pendiente abierto
-- «paga_factura_antes» de 300,00 € (el 3ba5770a-…); la ficha de cobro del 542 en QBO es la de la ficha 69d555fa-…, de la cuenta de
-- QBO, sin recibos devueltos o fallidos; el 542 está en lo leído de Cegid; el concepto 00001 existe. Si el cobro YA es de la ficha
-- del 542 por decisión de una persona, no se toca y PARA. Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando: lo cobrado no cambia. Para que entre en la emisión falta mandar la línea a Cegid: lo hace
-- Julio en «Facturar el mes» («Añadir 1 cobro a las facturas»), antes de emitir.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11): ids, claves, códigos e importes. Nada en el camino
-- del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0300_a20c_cobro_542.down.sql

create table if not exists public.conta_respaldo_a20c (
  tabla  text not null,
  fila   text not null,
  antes  jsonb not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a20c is
  'A20c · Cómo estaba, antes de la 0300, la fila de conta_banco_cobro del cobro de 300,00 € del 26/11 (mov:60bdbe36-…): para la vuelta atrás.';
alter table public.conta_respaldo_a20c enable row level security;
revoke all on public.conta_respaldo_a20c from public, anon, authenticated;

do $cobro_a_cuenta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (03/12, A20c)';
  v_tanda constant text := '20261209T0300_a20c_cobro_542';
  v_clave constant text := 'mov:60bdbe36-63bb-4563-b154-504ddccd6deb';
  v_mov   constant uuid := '60bdbe36-63bb-4563-b154-504ddccd6deb';
  v_pend  constant uuid := '3ba5770a-b4d7-467e-b9a4-719190bb33a8';
  v_p542  constant uuid := '69d555fa-a0b3-4858-86f8-9c485c15713d';
  v_texto constant text := 'Servicios contables junio-septiembre 2026 · pago a cuenta';
  v_n int; v_c jsonb;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20c · 0300: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  if exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov and b.decidido_party = v_p542 and b.decidido_en is not null) then
    raise exception 'A20c · 0300: el cobro % ya es de la ficha del 542 por decisión de una persona: no se toca. PARA.', v_clave;
  end if;
  if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov and round(b.importe * 100) = 30000
                   and b.fecha = date '2026-11-26' and b.mes = date '2026-11-01' and b.via = 'transferencia' and b.estado = 'sin_cliente'
                   and b.party_id is null and b.decidido_en is null and b.decidido_party is null and not b.decidido_ninguno) then
    raise exception 'A20c · 0300: el cobro % no está como se midió el 03/12 (noviembre, 300,00 €, transferencia, sin cliente, sin decisión de persona): PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_cobro_recibo where company_id = v_e and movement_id = v_mov) then
    raise exception 'A20c · 0300: el cobro % paga recibos de GoCardless: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave)
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave)
     or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave) then
    raise exception 'A20c · 0300: el cobro % ya tiene decisión, partes o líneas: no se pisa. PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)
               and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'A20c · 0300: el cobro % ya tiene una línea mandada: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave like v_clave || '%' and deshecho_at is null) then
    raise exception 'A20c · 0300: el cobro % tiene una corrección: PARA.', v_clave;
  end if;
  if (select count(*) from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null) <> 1
     or not exists (select 1 from public.conta_factura_pendiente where id = v_pend and company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null
                      and tipo = 'paga_factura_antes' and round(importe * 100) = 30000 and mes = date '2026-11-01') then
    raise exception 'A20c · 0300: el cobro % no tiene UN pendiente abierto «paga_factura_antes» de 300,00 € (el 3ba5770a-…) como el 03/12: PARA.', v_clave;
  end if;
  if not exists (select 1 from public.party where id = v_p542 and account_id = v_acc) then
    raise exception 'A20c · 0300: la ficha del 542 (69d555fa-…) no es de la cuenta de QBO: PARA.';
  end if;
  if (select count(*) from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 542) <> 1
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = 542 and party_id = v_p542) then
    raise exception 'A20c · 0300: el 542 no es en QBO la ficha de cobro de la ficha 69d555fa-…: PARA.';
  end if;
  if exists (select 1 from public.conta_gc_cobro g
               join public.conta_gc_mandato md on md.company_id = g.company_id and md.gc_id = g.mandato_gc_id
               join public.conta_gc_cliente k on k.company_id = g.company_id and k.gc_id = md.gc_cliente_id
              where g.company_id = v_e and k.party_id = v_p542 and g.estado in ('failed', 'charged_back') and g.importe > 0
                and not exists (select 1 from public.conta_gc_cobro_otra_via o where o.company_id = g.company_id and o.gc_id = g.gc_id)) then
    raise exception 'A20c · 0300: el 542 tiene recibos de GoCardless sin cobrar que el motor querría pagar con este cobro: PARA.';
  end if;
  if not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = 542) then
    raise exception 'A20c · 0300: el cliente 542 no está en lo leído de Cegid: PARA.';
  end if;
  if not exists (select 1 from public.conta_cegid_concepto where company_id = v_e and codigo = '00001') then
    raise exception 'A20c · 0300: el concepto 00001 no está en lo leído de Cegid: PARA.';
  end if;

  -- La base, como la calcula Sumied: 1 × 247,93 → base 247,93 + IVA 52,07 = 300,00 €, lo cobrado. Sale en céntimos: sin línea partida.
  v_c := public._conta_cifras_como_cegid(jsonb_build_array(jsonb_build_object('concepto', '00001', 'texto', v_texto, 'cantidad', 1, 'precio', 247.93, 'retencion', false)));
  if (v_c->>'total_cent')::bigint <> 30000 or (v_c->>'base_cent')::bigint <> 24793 or (v_c->>'iva_cent')::bigint <> 5207 or coalesce((v_c->>'ret_cent')::bigint, 0) <> 0 then
    raise exception 'A20c · 0300: 247,93 no da base 247,93 + IVA 52,07 = 300,00 € (%): PARA.', v_c;
  end if;

  -- El respaldo: la fila del cobro como estaba.
  insert into public.conta_respaldo_a20c (tabla, fila, antes)
  select 'conta_banco_cobro', b.movement_id::text, to_jsonb(b) from public.conta_banco_cobro b where b.movement_id = v_mov;

  -- 1 · El cobro es de la ficha del 542 (lo decide una persona) y queda como lo deja el motor con esa decisión.
  update public.conta_banco_cobro
     set decidido_party = v_p542, decidido_ninguno = false, decidido_por = null, decidido_nombre = v_quien, decidido_en = now(),
         party_id = v_p542, estado = 'casado', porque = 'Lo confirmó una persona', recargo = 0, cobro = importe
   where company_id = v_e and movement_id = v_mov;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20c · 0300: % cobros cambiados en vez de 1: PARA.', v_n; end if;

  -- 2 · La decisión: factura nueva al 542, 00001, con su texto, sin repartir (la base sale en céntimos).
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
  values (v_e, v_acc, v_clave, 'facturar', '00001', 542, v_texto, null, v_quien,
          jsonb_build_object('tanda', v_tanda, 'que', 'Factura nueva al 542 con el 00001, 300,00 € IVA incluido, a cuenta de una deuda de 605,00 €; no paga la 1/2500, pagada el 29/09 (QBO y Julio, 03/12).'));

  -- 3 · Fuera de «Pendientes»: resuelto en noviembre.
  update public.conta_factura_pendiente set resuelto_por = v_quien, resuelto_por_id = null, resuelto_at = now(), resuelto_mes = date '2026-11-01'
   where id = v_pend and company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20c · 0300: % pendientes resueltos en vez de 1: PARA.', v_n; end if;
  raise notice 'A20c · 0300: la transferencia de 300,00 € del 26/11 es del 542; factura nueva con el 00001 (base 247,93); sale de Pendientes.';
end $cobro_a_cuenta$;
