-- supabase/migrations/20261201T1635_r23x_decisiones_noviembre.sql
--
-- R23x · Tanda de datos · La revisión de QBO del 01/12 (Bitrix), que Julio confirma, sobre cuatro decisiones de noviembre que
-- daban un cobro por pago de una factura de antes y llevan FACTURA NUEVA de noviembre. Cambio de datos sobre lo que existe:
-- SOLO con «autorizo». No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
--   1 · El cobro del banco de 100,00 € del 01/11: QBO dijo el 30/11 que pagaba a cuenta de la 1/2275 (cliente 645); no la
--       paga (Julio, 02/12, opción B). Se quita su decisión y queda ABIERTO en Pendientes («paga_factura_antes», sin factura),
--       sin cliente. La ficha que el banco le propone (la 122) no es la de quien paga, pero aquí NO se toca: «No es de ningún
--       cliente» lo sacaría de los cobros (no_es_cobro) y la ficha buena no es de QBO; se dice en el parte.
--   2 · Los 338,80 € del cliente 54 (Julio, 02/12, opción B): son UNA vez, la del 13/11. El cobro del 13/11 pagaba la 1/2534
--       (314,60) y la 3/123 (24,20); ninguna de las dos (la 1/2534 es una cuota devuelta que no se facturó, y las dos se cobraron
--       el 14/10, ERP10 y banco). Su decisión pasa a «facturar» al 54 con las TRES líneas que ya estaban mandadas a Cegid el 30/11
--       desde el cobro del 16/11 (incidencias 2, 3 y 4: 121,00 + 193,60 + 24,20 de Contasimple): esas tres líneas y sus tres
--       filas de conta_cegid_incidencia pasan del cobro del 16/11 al del 13/11 (origen_clave, gc_cobro_id y movement_id), sin
--       crear ninguna línea nueva. El cobro del 16/11 (otros 338,80 €) se queda SIN decisión y ABIERTO en Pendientes como «no se
--       sabe de quién es» (el concepto del banco habla de las cuentas anuales de otra sociedad; falta NIF, dirección y cuánto es
--       suplido).
--   3 · El cobro del banco de 18,22 € del 11/11: QBO dijo el 27/11 que pagaba la 1/994 (cliente 700); según QBO (27/11) es
--       de otro cliente, el 723: «pago diferencia en honorarios por su declaración de la renta». No paga ninguna factura de
--       antes: se factura en noviembre al 723, concepto 0017 (el de la renta en las facturas de Cegid de QBO), «Diferencia de
--       honorarios de su declaración de la renta». Sin partes.
--   4 · El cobro del banco de 60,00 € del 10/11 (cliente 1008): QBO dijo el 27/11 que pagaba la 1/2524; la 1/2524 ya está
--       cobrada en ERP10 el 07/10 (Julio, 01/12): este cobro es un servicio nuevo. Se factura en noviembre con el concepto 0035
--       (el que usa QBO en sus facturas de Cegid para las citas y consultas: 28 líneas en 2026), «Sesión de asesoría». Sin partes.
--   Cada decisión de antes, ENTERA, con sus partes, en «antes» de la nueva (sin borrar rastro), con quién y por qué. Lo que no
--   tiene decisión nueva (la del 16/11 con sus líneas, la del 100,00 € con su parte) y cómo estaban las tres incidencias, en
--   conta_respaldo_r23x, para la vuelta atrás exacta.
-- Guarda, antes de escribir nada: cada cobro existe con su importe en noviembre; su decisión y sus partes son exactamente las
-- medidas el 01/12 y el 02/12 (solo SELECT); el del 13/11 no tiene ninguna línea ni nada mandado; el del 16/11 tiene sus tres
-- líneas y sus tres incidencias mandadas, y nada más; ni el del 16/11 ni el de 100,00 € están abiertos en Pendientes; las
-- facturas de Cegid son de su cliente y su total; cada cliente tiene su ficha con su código. Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando al céntimo: lo cobrado no cambia. Con la 1625, medido el 02/12: «existente» 3.992,09 →
-- 3.316,77; «nueva» igual (24.078,69: los 338,80 € del 54 pasan del 16/11 al 13/11); pendiente 1.127,80 → 1.803,12.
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
  v_quien_erp constant text := 'Julio Gª Colón, 01/12: factura ya cobrada en octubre según ERP10 y banco';
  v_1008  constant text := 'mov:e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9';
  v_16    constant text := 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  v_mov13 constant uuid := 'd026732c-0bdf-49ed-a3ab-9b8ccef46931';
  v_mov16 constant uuid := '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  v_quienb constant text := 'Julio (02/12, opción B)';
  v_porque constant text := 'Regla de QBO del 01/12: todo lo cobrado en el mes lleva factura de ese mes, salvo lo que ya tiene factura en Cegid y los suplidos; una cuota devuelta se factura en el mes en que se cobra.';
  r record; v_antes jsonb; v_partes text; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23x · 1635: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for r in select * from (values
      (v_645, 10000, 'paga_factura', 645, '1/2275', '1/2275:10000', null::int),
      (v_54,  33880, 'paga_factura',  54, '1/2534', '1/2534:31460|3/123:2420', 54),
      (v_723,  1822, 'paga_factura', 700, '1/994',  null, 723),
      (v_1008, 6000, 'paga_factura', 1008, '1/2524', null, 1008)) x(clave, cent, decision, cliente, factura, partes, nuevo) loop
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
    -- El de 100,00 € no lleva decisión nueva (va a Pendientes): no se le pide cliente.
    if r.nuevo is not null and (not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = r.nuevo)
       or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = r.nuevo)) then
      raise exception 'R23x · 1635: el cliente % no está en Cegid o no tiene ficha en Sumied: PARA.', r.nuevo;
    end if;
  end loop;
  for r in select * from (values ('1/2275', 645, 12100), ('1/2534', 54, 31460), ('3/123', 54, 2420), ('1/994', 700, 1822), ('1/2524', 1008, 6000)) x(factura, cliente, total) loop
    if not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = r.factura and f.cliente = r.cliente and round(f.total * 100) = r.total) then
      raise exception 'R23x · 1635: la factura % de Cegid no es del cliente % por % céntimos: PARA.', r.factura, r.cliente, r.total;
    end if;
  end loop;

  -- El cobro del 16/11: 338,80 € en noviembre, «facturar» al 54 (00001) sin partes, con sus tres líneas y sus tres incidencias
  -- mandadas (las 2, 3 y 4 del 54), y nada más vivo con sus claves.
  if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and b.movement_id = v_mov16 and round(b.importe * 100) = 33880 and b.mes = date '2026-11-01') then
    raise exception 'R23x · 1635: el cobro del 16/11 no es de 338,80 € en noviembre: PARA.';
  end if;
  if not exists (select 1 from public.conta_banco_decision d where d.company_id = v_e and d.clave = v_16 and d.decision = 'facturar' and d.cliente = 54
                   and d.concepto = '00001' and d.factura is null)
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_16)
     or (select string_agg(l.n || ':' || l.concepto || ':' || l.cent, ' ' order by l.n) from public.conta_banco_decision_linea l where l.company_id = v_e and l.clave = v_16)
        is distinct from '1:00001:12100 2:0008:19360 3:0016:2420' then
    raise exception 'R23x · 1635: la decisión del cobro del 16/11 y sus líneas no son las medidas el 02/12: PARA.';
  end if;
  if (select string_agg(i.incidencia || ':' || i.gc_cobro_id || ':' || round(i.total * 100) || ':' || i.cliente || ':' || i.estado || ':' || coalesce(i.movement_id::text, '-'), ' ' order by i.incidencia)
        from public.conta_cegid_incidencia i where i.company_id = v_e and (i.origen_clave = v_16 or i.gc_cobro_id like v_16 || '%' or i.movement_id = v_mov16))
     is distinct from format('2:%s:12100:54:mandada:%s 3:%s:l2:19360:54:mandada:%s 4:%s:l3:2420:54:mandada:%s', v_16, v_mov16, v_16, v_mov16, v_16, v_mov16) then
    raise exception 'R23x · 1635: las líneas mandadas del cobro del 16/11 no son las 2, 3 y 4 del 54 como el 02/12: PARA.';
  end if;
  if exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_e and (i.origen_clave = v_54 or i.gc_cobro_id like v_54 || '%' or i.movement_id = v_mov13)) then
    raise exception 'R23x · 1635: el cobro del 13/11 ya tiene alguna línea en Cegid: PARA.';
  end if;
  if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave in (v_16, v_645) and deshecho_at is null and resuelto_at is null) then
    raise exception 'R23x · 1635: el cobro del 16/11 o el de 100,00 € ya está abierto en Pendientes: PARA.';
  end if;

  -- El respaldo de lo que no tiene decisión nueva: la del 16/11 con sus líneas, la del 100,00 € con su parte, y las tres incidencias.
  create table if not exists public.conta_respaldo_r23x (que text not null, clave text not null, antes jsonb, at timestamptz not null default now(), primary key (que, clave));
  comment on table public.conta_respaldo_r23x is
    'R23x · 1635 · Cómo estaban la decisión del cobro del 16/11 (con sus líneas), la del cobro de 100,00 € del 01/11 (con su parte), las incidencias 2, 3 y 4 de QBO y qué filas de Pendientes abrió la 1635: para la vuelta atrás exacta.';
  alter table public.conta_respaldo_r23x enable row level security;
  revoke all on public.conta_respaldo_r23x from public, anon, authenticated;
  insert into public.conta_respaldo_r23x (que, clave, antes)
  select 'decision', d.clave, jsonb_build_object('decision', to_jsonb(d) - 'company_id' - 'account_id' - 'clave',
           'partes', (select jsonb_agg(to_jsonb(p) - 'company_id' - 'account_id' - 'clave' order by p.factura) from public.conta_banco_decision_parte p where p.company_id = v_e and p.clave = d.clave),
           'lineas', (select jsonb_agg(to_jsonb(l) - 'company_id' - 'account_id' - 'clave' order by l.n) from public.conta_banco_decision_linea l where l.company_id = v_e and l.clave = d.clave))
    from public.conta_banco_decision d where d.company_id = v_e and d.clave in (v_16, v_645);
  insert into public.conta_respaldo_r23x (que, clave, antes)
  select 'incidencia', i.id::text, jsonb_build_object('origen_clave', i.origen_clave, 'gc_cobro_id', i.gc_cobro_id, 'movement_id', i.movement_id)
    from public.conta_cegid_incidencia i where i.company_id = v_e and i.origen_clave = v_16;

  -- 1 y 2 · Cada decisión nueva, con la de antes ENTERA (y sus partes) en «antes». Las partes se van con ella (en cascada).
  for r in select * from (values
      (v_54,  '00001',  54, null, v_quien_erp,
       'QBO (01/12): la 1/2534 (314,60) es una cuota devuelta que no se facturó; y la 1/2534 y la 3/123 se cobraron el 14/10 (ERP10 y banco). Los 338,80 € del 13/11, enteros a factura nueva de noviembre, con las tres líneas mandadas el 30/11 desde el cobro del 16/11 (Julio, 02/12, opción B).'),
      (v_723, '0017',  723, 'Diferencia de honorarios de su declaración de la renta', v_quien723,
       'QBO (27/11 y 01/12): el pago de 18,22 € del 11/11 no paga la 1/994 del 700; es del 723, diferencia de honorarios de su renta; se factura en noviembre.'),
      (v_1008, '0035', 1008, 'Sesión de asesoría', v_quien_erp,
       'La 1/2524 ya está cobrada en ERP10 el 07/10: el pago de 60,00 € del 10/11 es un servicio nuevo; se factura en noviembre.')) x(clave, concepto, cliente, texto, quien, que) loop
    select jsonb_build_object('tanda', v_tanda, 'quien', r.quien, 'porque', v_porque, 'que', r.que,
             'decision', to_jsonb(d) - 'company_id' - 'account_id' - 'clave',
             'partes', (select jsonb_agg(to_jsonb(p) - 'company_id' - 'account_id' - 'clave' order by p.factura) from public.conta_banco_decision_parte p where p.company_id = v_e and p.clave = r.clave))
      into v_antes from public.conta_banco_decision d where d.company_id = v_e and d.clave = r.clave;
    delete from public.conta_banco_decision where company_id = v_e and clave = r.clave;
    insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
    values (v_e, v_acc, r.clave, 'facturar', r.concepto, r.cliente, r.texto, null, r.quien, v_antes);
  end loop;
  -- 2 · Entero, con las TRES líneas que ya estaban (y mandadas) en el cobro del 16/11: pasan al del 13/11, sin crear ninguna.
  update public.conta_banco_decision_linea set clave = v_54 where company_id = v_e and clave = v_16;
  update public.conta_cegid_incidencia set origen_clave = v_54, gc_cobro_id = v_54 || substr(gc_cobro_id, length(v_16) + 1), movement_id = v_mov13
   where company_id = v_e and origen_clave = v_16 and estado = 'mandada';
  -- El cobro del 16/11, sin decisión y abierto en Pendientes.
  delete from public.conta_banco_decision where company_id = v_e and clave = v_16;
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por)
  values (v_acc, v_e, v_16, 'no_se_sabe_quien', date '2026-11-01', null, 338.80,
          'Concepto del banco: cuentas anuales de otra sociedad; falta NIF, dirección y cuánto es suplido', v_quienb);
  -- 1 · El de 100,00 €: sin decisión y abierto en Pendientes, sin factura (la parte de la 1/2275 se va en cascada).
  delete from public.conta_banco_decision where company_id = v_e and clave = v_645;
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por)
  values (v_acc, v_e, v_645, 'paga_factura_antes', date '2026-11-01', null, 100.00,
          'No paga la 1/2275 (Julio, 02/12). Falta saber qué factura paga; la ficha que propone el banco (122) no es la de quien paga.', v_quienb);
  insert into public.conta_respaldo_r23x (que, clave, antes)
  select 'pendiente', p.id::text, jsonb_build_object('clave', p.clave) from public.conta_factura_pendiente p
   where p.company_id = v_e and p.clave in (v_16, v_645) and p.dejado_por = v_quienb and p.deshecho_at is null and p.resuelto_at is null;

  -- Al acabar: las cuatro decisiones, sin rastro perdido, y lo del 13/11 sumando su cobro (121,00 + 193,60 + 24,20).
  select count(*) into v_n from public.conta_banco_decision where company_id = v_e and quien in (v_quien, v_quien723, v_quien_erp) and antes->>'tanda' = v_tanda and antes ? 'decision';
  if v_n <> 3 then raise exception 'R23x · 1635: al acabar hay % de las 3 decisiones: PARA.', v_n; end if;
  if (select sum(cent) from public.conta_banco_decision_linea where company_id = v_e and clave = v_54) <> 33880
     or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave in (v_16, v_645))
     or exists (select 1 from public.conta_banco_decision where company_id = v_e and clave in (v_16, v_645))
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave in (v_645, v_54, v_723, v_1008))
     or (select count(*) from public.conta_cegid_incidencia where company_id = v_e and origen_clave = v_54 and movement_id = v_mov13 and estado = 'mandada'
           and gc_cobro_id in (v_54, v_54 || ':l2', v_54 || ':l3')) <> 3
     or exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = v_16 or gc_cobro_id like v_16 || '%' or movement_id = v_mov16))
     or (select count(*) from public.conta_respaldo_r23x where que = 'pendiente') <> 2 then
    raise exception 'R23x · 1635: las líneas, las incidencias o Pendientes no quedan como deben: PARA.';
  end if;
  raise notice 'R23x · 1635: 13/11 del 54 → facturar con sus 3 líneas mandadas (338,80 €, una vez); 16/11 y 100,00 € → Pendientes; 18,22 € al 723 y 60,00 € → facturar.';
end $respuestas$;
