-- supabase/migrations/20261201T1635_r23x_decisiones_noviembre.sql
--
-- R23x · Tanda de datos · La revisión de QBO del 01/12 (Bitrix), que Julio confirma, sobre tres decisiones de noviembre que
-- daban un cobro por pago de una factura de antes y llevan FACTURA NUEVA de noviembre. Cambio de datos sobre lo que existe:
-- SOLO con «autorizo». No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
--   1 · El cobro del banco de 100,00 € del 01/11 (cliente 645): QBO dijo el 30/11 que pagaba a cuenta de la 1/2275; no la paga:
--       se factura en noviembre (concepto 00016, el del trámite de esa factura). Sin partes.
--   2 · El cobro del banco de 338,80 € del 13/11 (cliente 54): pagaba la 1/2534 (314,60) y la 3/123 (24,20). La 1/2534 no
--       (cuota devuelta, no se facturó al devolverse): esos 314,60 € se facturan en noviembre, en dos líneas como su cobro del
--       16/11 (R23m): gestoría 121,00 (00001) y tarifa única hasta 10 empleados 193,60 (0008). La 3/123 sí: se queda.
--   3 · El cobro del banco de 18,22 € del 11/11: QBO dijo el 27/11 que pagaba la 1/994 (cliente 700); según QBO (27/11) es
--       de otro cliente, el 723: «pago diferencia en honorarios por su declaración de la renta». No paga ninguna factura de
--       antes: se factura en noviembre al 723, concepto 0017 (el de la renta en las facturas de Cegid de QBO), «Diferencia de
--       honorarios de su declaración de la renta». Sin partes.
--   Cada decisión de antes, ENTERA, con sus partes, en «antes» de la nueva (sin borrar rastro), con quién y por qué.
-- Guarda, antes de escribir nada: cada cobro existe con su importe en noviembre; su decisión y sus partes son exactamente las
-- medidas el 01/12; no tiene ninguna línea mandada; las facturas de Cegid son de su cliente y su total; cada cliente tiene su
-- ficha con su código. Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando al céntimo: lo cobrado no cambia; 432,82 € dejan «Pagos de facturas que ya existían» y
-- quedan pendientes de añadir a la factura del mes hasta que se manden desde «Facturar el mes».
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres de clientes (T11). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261201T1635_r23x_decisiones_noviembre.down.sql

do $respuestas$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'Julio Gª Colón, revisión de QBO del 01/12';
  v_tanda constant text := '20261201T1635_r23x_decisiones_noviembre';
  v_645   constant text := 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  v_54    constant text := 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  v_723   constant text := 'mov:b346eefb-b9ed-436c-a235-4b9d28bc7792';
  v_quien723 constant text := 'Julio Gª Colón, respuesta de QBO del 27/11 y revisión del 01/12';
  v_porque constant text := 'Regla de QBO del 01/12: todo lo cobrado en el mes lleva factura de ese mes, salvo lo que ya tiene factura en Cegid y los suplidos; una cuota devuelta se factura en el mes en que se cobra.';
  r record; v_antes jsonb; v_partes text; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23x · 1635: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for r in select * from (values
      (v_645, 10000, 'paga_factura', 645, '1/2275', '1/2275:10000', 645),
      (v_54,  33880, 'paga_factura',  54, '1/2534', '1/2534:31460|3/123:2420', 54),
      (v_723,  1822, 'paga_factura', 700, '1/994',  null, 723)) x(clave, cent, decision, cliente, factura, partes, nuevo) loop
    if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and 'mov:' || b.movement_id = r.clave and round(b.importe * 100) = r.cent and b.mes = date '2026-11-01') then
      raise exception 'R23x · 1635: el cobro % de % céntimos no está en noviembre como se midió el 01/12: PARA.', r.clave, r.cent;
    end if;
    if not exists (select 1 from public.conta_banco_decision d where d.company_id = v_e and d.clave = r.clave and d.decision = r.decision and d.cliente = r.cliente
                    and d.factura = r.factura and d.concepto is null) then
      raise exception 'R23x · 1635: la decisión del cobro % ya no es la medida el 01/12 (paga la %): no se pisa. PARA.', r.clave, r.factura;
    end if;
    select string_agg(p.factura || ':' || p.cent, '|' order by p.factura) into v_partes from public.conta_banco_decision_parte p where p.company_id = v_e and p.clave = r.clave;
    if v_partes is distinct from r.partes then
      raise exception 'R23x · 1635: lo que paga de cada factura el cobro % ya no es lo medido el 01/12 (% en vez de %): PARA.', r.clave, v_partes, r.partes;
    end if;
    if exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = r.clave) then
      raise exception 'R23x · 1635: el cobro % ya tiene líneas de facturar: PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23x · 1635: el cobro % ya tiene una línea mandada: PARA.', r.clave;
    end if;
    -- El 645 no tiene ficha en Sumied con su código (medido el 01/12: ninguna ficha con su NIF): la decisión se apunta igual
    -- (es lo que dice QBO) y «Facturar el mes» no lo manda hasta que la tenga. Los otros dos, con su ficha.
    if not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = r.nuevo)
       or (r.nuevo <> 645 and not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = r.nuevo)) then
      raise exception 'R23x · 1635: el cliente % no está en Cegid o no tiene ficha en Sumied: PARA.', r.nuevo;
    end if;
  end loop;
  for r in select * from (values ('1/2275', 645, 12100), ('1/2534', 54, 31460), ('3/123', 54, 2420), ('1/994', 700, 1822)) x(factura, cliente, total) loop
    if not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = r.factura and f.cliente = r.cliente and round(f.total * 100) = r.total) then
      raise exception 'R23x · 1635: la factura % de Cegid no es del cliente % por % céntimos: PARA.', r.factura, r.cliente, r.total;
    end if;
  end loop;

  -- 1 y 2 · Cada decisión nueva, con la de antes ENTERA (y sus partes) en «antes». Las partes se van con ella (en cascada).
  for r in select * from (values
      (v_645, '00016', 645, 'Trámite de aplazamiento', v_quien,
       'QBO (01/12): el pago de 100,00 € del 01/11 no paga la 1/2275; se factura en noviembre.'),
      (v_54,  '00001',  54, null, v_quien,
       'QBO (01/12): de los 338,80 € del 13/11, la 1/2534 (314,60) no (cuota devuelta, no se facturó); se factura en noviembre. La 3/123 (24,20) sí.'),
      (v_723, '0017',  723, 'Diferencia de honorarios de su declaración de la renta', v_quien723,
       'QBO (27/11 y 01/12): el pago de 18,22 € del 11/11 no paga la 1/994 del 700; es del 723, diferencia de honorarios de su renta; se factura en noviembre.')) x(clave, concepto, cliente, texto, quien, que) loop
    select jsonb_build_object('tanda', v_tanda, 'quien', r.quien, 'porque', v_porque, 'que', r.que,
             'decision', to_jsonb(d) - 'company_id' - 'account_id' - 'clave',
             'partes', (select jsonb_agg(to_jsonb(p) - 'company_id' - 'account_id' - 'clave' order by p.factura) from public.conta_banco_decision_parte p where p.company_id = v_e and p.clave = r.clave))
      into v_antes from public.conta_banco_decision d where d.company_id = v_e and d.clave = r.clave;
    delete from public.conta_banco_decision where company_id = v_e and clave = r.clave;
    insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
    values (v_e, v_acc, r.clave, 'facturar', r.concepto, r.cliente, r.texto, null, r.quien, v_antes);
  end loop;
  -- 2 · La 3/123 (24,20) se queda; lo demás, en dos líneas, como el cobro del 16/11 del mismo cliente.
  insert into public.conta_banco_decision_parte (company_id, clave, factura, cent, account_id, quien) values (v_e, v_54, '3/123', 2420, v_acc, v_quien);
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien) values
    (v_e, v_54, 1, '00001', 'Gestoría mensual · pago de una cuota devuelta, cobrado el 13/11/2026', 12100, v_acc, v_quien),
    (v_e, v_54, 2, '0008',  'Tarifa única hasta 10 empleados · pago de una cuota devuelta, cobrado el 13/11/2026', 19360, v_acc, v_quien);

  -- Al acabar: las tres decisiones, sin rastro perdido, y lo del 13/11 sumando su cobro (24,20 + 121,00 + 193,60).
  select count(*) into v_n from public.conta_banco_decision where company_id = v_e and quien in (v_quien, v_quien723) and antes->>'tanda' = v_tanda and antes ? 'decision';
  if v_n <> 3 then raise exception 'R23x · 1635: al acabar hay % de las 3 decisiones: PARA.', v_n; end if;
  if (select sum(cent) from public.conta_banco_decision_parte where company_id = v_e and clave = v_54) + (select sum(cent) from public.conta_banco_decision_linea where company_id = v_e and clave = v_54) <> 33880
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave in (v_645, v_723)) then
    raise exception 'R23x · 1635: las partes y las líneas no suman los cobros: PARA.';
  end if;
  raise notice 'R23x · 1635: 3 decisiones de «paga una factura» a «se factura en noviembre» (100,00 €, 314,60 € y 18,22 € al 723); la 3/123 (24,20 €) se queda.';
end $respuestas$;
