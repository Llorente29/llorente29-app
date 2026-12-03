-- supabase/migrations/20261203T0910_a17_pago_1_2746.sql
--
-- A17 · La transferencia de 537,60 € del 12/11 paga la 2026/1/2746 (cliente de Cegid 159, 17/11, 537,60 €), que ya existía en
-- Cegid: no lleva factura nueva (revisión de QBO del 01/12, que Julio confirma el 03/12). Cambio de datos sobre lo que existe.
-- No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
-- Hoy el cobro (mov:279a729e-…) está abierto en «Pendientes» como «paga_sin_recibo» (dejado el 03/12, 02:05): Sumied no lo
-- casó con la 1/2746 porque la factura es de después del cobro. Esta tanda:
--   1 · Le pone la decisión «paga_factura» al 159 con la 1/2746, entera (537,60 de 537,60): sin partes. Lo mismo que los
--       botones de «Facturar el mes» y las tandas R23l y R23q.
--   2 · Lo saca de «Pendientes» como resuelto en noviembre (resuelto_por = la tanda), como la R23l.
--
-- Guarda, antes de escribir nada: el cobro existe en noviembre por 537,60 €; no tiene decisión, ni partes, ni línea mandada, ni
-- corrección viva; tiene UN pendiente abierto, «paga_sin_recibo», de 537,60 €; la 1/2746 existe una sola vez en lo leído de
-- Cegid, de 2026, del 159, del 17/11, por 537,60 €, y no la paga ya otro cobro (ni decisión ni parte); el 159 está en Cegid.
-- Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando: lo cobrado no cambia; 537,60 € pasan de «pendiente» a «factura que ya existe» (medido
-- el 03/12: existente 2.778,17 → 3.315,77; pendiente 2.104,20 → 1.566,60; nueva, suplidos y diferencia (0), igual).
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11): ids, claves, códigos e importes. Nada en el camino
-- del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261203T0910_a17_pago_1_2746.down.sql

do $pago_existente$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (01/12 y 03/12, A17)';
  v_tanda constant text := '20261203T0910_a17_pago_1_2746';
  v_clave constant text := 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8';
  v_mov   constant uuid := '279a729e-320c-48a2-a66c-8465b2a6fbc8';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A17 · 0910: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov and round(b.importe * 100) = 53760 and b.mes = date '2026-11-01') then
    raise exception 'A17 · 0910: el cobro % no está en noviembre por 537,60 € como se midió el 03/12: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave) then
    raise exception 'A17 · 0910: el cobro % ya tiene una decisión: no se pisa. PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave)
     or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave) then
    raise exception 'A17 · 0910: el cobro % ya tiene partes o líneas: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)
               and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'A17 · 0910: el cobro % ya tiene una línea mandada: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave = v_clave and deshecho_at is null) then
    raise exception 'A17 · 0910: el cobro % tiene una corrección: PARA.', v_clave;
  end if;
  if (select count(*) from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null) <> 1
     or not exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null
                      and tipo = 'paga_sin_recibo' and round(importe * 100) = 53760 and mes = date '2026-11-01') then
    raise exception 'A17 · 0910: el cobro % no tiene UN pendiente abierto «paga_sin_recibo» de 537,60 € como el 03/12: PARA.', v_clave;
  end if;
  if (select count(*) from public.conta_cegid_factura f where f.company_id = v_e and f.serie || '/' || f.codigo = '1/2746') <> 1
     or not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = '1/2746'
                      and f.cliente = 159 and f.fecha_cegid = 20261117 and round(f.total * 100) = 53760) then
    raise exception 'A17 · 0910: la 1/2746 de Cegid no es la de 2026 del 159, del 17/11, por 537,60 €: PARA.';
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and decision = 'paga_factura' and factura = '1/2746')
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and factura = '1/2746') then
    raise exception 'A17 · 0910: la 1/2746 ya la paga otro cobro: PARA.';
  end if;
  if not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = 159) then
    raise exception 'A17 · 0910: el cliente 159 no está en lo leído de Cegid: PARA.';
  end if;

  -- 1 · La decisión: paga la 1/2746 entera.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
  values (v_e, v_acc, v_clave, 'paga_factura', null, 159, null, '1/2746', v_quien,
          jsonb_build_object('tanda', v_tanda, 'que', 'La factura ya existía en Cegid (17/11) y este cobro la paga: sin factura nueva (QBO, 01/12; Julio, 03/12).'));

  -- 2 · Fuera de «Pendientes»: resuelto en noviembre.
  update public.conta_factura_pendiente set resuelto_por = v_quien, resuelto_por_id = null, resuelto_at = now(), resuelto_mes = date '2026-11-01'
   where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null and tipo = 'paga_sin_recibo';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A17 · 0910: % pendientes resueltos en vez de 1: PARA.', v_n; end if;
  raise notice 'A17 · 0910: la transferencia de 537,60 € del 12/11 paga la 1/2746 (159); sale de Pendientes.';
end $pago_existente$;
