-- supabase/migrations/20261130T2330_r23q_dos_pagos_tarjeta_60.sql
--
-- R23q · Los dos pagos con tarjeta de 60,00 € del 03/11/2026 (decisión de Julio del 30/11, 20:17). Cambio de datos sobre lo
-- que existe: SOLO con «autorizo». No habla con Cegid, ni con Bitrix24; no manda, no emite.
--
-- El CRM da los dos por facturados (etapa «factura_final») y hoy van «por confirmar», sin ficha: la relación del mes no sabe
-- qué factura paga cada uno («falta saber cuál es. Puede ser: 2026/1/2537, 2026/1/2737, 2026/1/2738»). Son pagos de facturas
-- ya emitidas en Cegid:
--   tpv:2026-11-03T14:14:23Z|60.00 (negociación 25345) → paga la 1/2737 (29/10, cliente de Cegid 872, 60,00 €);
--   tpv:2026-11-03T15:55:30Z|60.00 (negociación 26781) → paga la 1/2738 (03/11, cliente de Cegid 1259, 60,00 €).
-- No se sabe qué pago hizo cada cliente: los dos son de 60,00 € el mismo día y Julio acepta este reparto (la contabilidad no
-- cambia).
--
-- Cómo (lo mismo que los botones de «Facturar el mes» y las tandas R23l y R23m): una decisión «paga_factura» por pago en
-- conta_banco_decision, con su cliente y su factura. Paga la factura entera (60,00 de 60,00): sin partes. No toca
-- conta_banco_cobro_tarjeta (lo escribe la lectura del CRM; la relación toma el cliente de la decisión) ni ninguna ficha.
-- Ninguno de los dos está en «Pendientes» ni tiene línea mandada.
--
-- Guarda, antes de escribir nada: cada pago existe con su importe, abonado, en la etapa «factura_final», «por confirmar» y
-- sin ficha; ninguno tiene decisión, línea mandada, pendiente vivo ni corrección; cada factura existe en lo leído de Cegid
-- (una sola, de 2026) con su cliente, su día y su total, y nadie la paga ya (ni decisión ni parte); cada cliente está en
-- Cegid. Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando: lo cobrado no cambia; los 120,00 € siguen en «factura que ya existe», ahora con su
-- número y su cliente.
-- Sin la empresa de QBO (staging), no hace nada. Sin nombres ni NIF (T11): ids, claves, códigos e importes. Nada en el
-- camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2330_r23q_dos_pagos_tarjeta_60.down.sql

do $dos_pagos$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'Julio (30/11, R23q)';
  v_tanda constant text := '20261130T2330_r23q_dos_pagos_tarjeta_60';
  r record; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23q · 2330: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for r in select * from (values
      ('tpv:2026-11-03T14:14:23Z|60.00', '25345', '1/2737',  872, 20261029),
      ('tpv:2026-11-03T15:55:30Z|60.00', '26781', '1/2738', 1259, 20261103)) x(clave, crm, factura, cliente, dia) loop
    if (select count(*) from public.conta_banco_cobro_tarjeta t
         where t.company_id = v_e and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = r.clave and round(t.importe * 100) = 6000
           and t.movement_id is not null and t.crm_id = r.crm and t.etapa = 'factura_final' and t.estado = 'por_confirmar'
           and t.party_id is null and t.cegid_codigo is null) <> 1 then
      raise exception 'R23q · 2330: el pago con tarjeta % (negociación %) no está como se midió el 30/11: PARA.', r.clave, r.crm;
    end if;
    if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = r.clave) then
      raise exception 'R23q · 2330: el pago % ya tiene una decisión: no se pisa. PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = r.clave) then
      raise exception 'R23q · 2330: el pago % ya tiene partes: no se pisa. PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23q · 2330: el pago % ya tiene una línea mandada: PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = r.clave and deshecho_at is null and resuelto_at is null) then
      raise exception 'R23q · 2330: el pago % está en Pendientes: no se midió así el 30/11. PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave = r.clave and deshecho_at is null) then
      raise exception 'R23q · 2330: el pago % tiene una corrección: PARA.', r.clave;
    end if;
    if (select count(*) from public.conta_cegid_factura f where f.company_id = v_e and f.serie || '/' || f.codigo = r.factura) <> 1
       or not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = r.factura
                        and f.cliente = r.cliente and f.fecha_cegid = r.dia and round(f.total * 100) = 6000) then
      raise exception 'R23q · 2330: la factura % de Cegid no es la de 2026 del cliente %, del %, por 60,00 €: PARA.', r.factura, r.cliente, r.dia;
    end if;
    if exists (select 1 from public.conta_banco_decision where company_id = v_e and decision = 'paga_factura' and factura = r.factura)
       or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and factura = r.factura) then
      raise exception 'R23q · 2330: la factura % ya la paga otro cobro: PARA.', r.factura;
    end if;
    if not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = r.cliente) then
      raise exception 'R23q · 2330: el cliente % no está en lo leído de Cegid: PARA.', r.cliente;
    end if;
  end loop;

  -- Las dos decisiones: cada pago, su factura entera.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
  select v_e, v_acc, x.clave, 'paga_factura', null, x.cliente, null, x.factura, v_quien, jsonb_build_object('tanda', v_tanda, 'crm_id', x.crm)
    from (values
      ('tpv:2026-11-03T14:14:23Z|60.00', '25345', '1/2737',  872),
      ('tpv:2026-11-03T15:55:30Z|60.00', '26781', '1/2738', 1259)) x(clave, crm, factura, cliente);
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'R23q · 2330: % de las 2 decisiones: PARA.', v_n; end if;
  raise notice 'R23q · 2330: 2 pagos con tarjeta de 60,00 € del 03/11 pagan la 1/2737 (872) y la 1/2738 (1259).';
end $dos_pagos$;
