-- supabase/migrations/20261209T0800_a20g_visto_bueno_serie_1.sql
--
-- A20g · El visto bueno de QBO de la serie 1 de noviembre, con lo que de verdad se factura. «Emitir las facturas» para (03/12,
-- 17:47): «Lo emitido (0), este lote (203, 24.931,81 €) y lo que queda fuera (0) no dan el visto bueno de QBO de la serie 1 (204
-- facturas, 25.991,81 €)». Las revisiones (y con ellas el visto bueno que dio Julio el 03/12 a las 17:06) cuentan lo mandado de
-- cada cliente, también las 2 líneas que «No se factura» (1.060,00 €):
--   · el 1008: su única línea (60,00 €) ya está en la 2026/1/2524 (corrección del 03/12): no tiene factura, y su revisión «bien»
--     sigue viva (como el 54 de la serie 3 en la A17c);
--   · el 1266: su línea de 1.000,00 € es un suplido recibido (no se factura); su factura es de 284,00 €, y su revisión dice 1.284,00.
-- Esta tanda deja las revisiones y el visto bueno como lo que se emite (203 facturas, 24.931,81 €), igual que la pantalla de
-- revisar («No se factura 1.060,00 € · se factura …»):
--   1 · la revisión del 1008, sustituida (ya no hay factura);
--   2 · la del 1266, sustituida por otra «bien» de 284,00 € (la misma revisión, con el total de su factura);
--   3 · el visto bueno de la serie 1, sustituido por otro de 203 facturas y 24.931,81 €, a nombre de Julio (es el mismo visto
--       bueno, sin lo que no se factura).
-- No toca correcciones, ni lo mandado a Cegid, ni las decisiones, ni la serie 3. No manda ni emite.
--
-- Guarda, antes de escribir nada: el visto bueno vivo de la serie 1 es el de las 17:06 (204 · 25.991,81); las correcciones «No se
-- factura» vivas de la serie 1 de noviembre son exactamente esas dos líneas (1008 · 60,00 y 1266 · 1.000,00); el 1008 no tiene
-- otra línea viva sin corrección y el 1266 tiene otra de 284,00; sus revisiones vivas son una cada uno («bien», 60,00 y
-- 1.284,00); las revisiones vivas de la serie 1 son 204 · 25.991,81. Si algo no es así, PARA sin tocar nada. Al acabar: 203
-- revisiones vivas por 24.931,81 € y el visto bueno igual; si no, PARA.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11). Nada en el camino del pedido.
--
-- destruye: update sobre conta_factura_revision y conta_factura_visto_bueno (sustituir); insert en las dos. Pide autorizo.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0800_a20g_visto_bueno_serie_1.down.sql

do $vb$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_mes   constant date := date '2026-11-01';
  v_marca constant text := 'Lo que se factura, sin lo que no se factura (tanda A20g)';
  v_quien constant text := 'Julio Gª Colón (visto bueno del 03/12, sin las 2 líneas que no se facturan · A20g)';
  v_vb public.conta_factura_visto_bueno; r1266 public.conta_factura_revision; v_n int; v_c numeric;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20g · 0800: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  select * into v_vb from public.conta_factura_visto_bueno where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null;
  if v_vb.id is null or v_vb.facturas <> 204 or round(v_vb.total * 100) <> 2599181 then
    raise exception 'A20g · 0800: el visto bueno vivo de la serie 1 no es el de 204 facturas y 25.991,81 €: PARA.';
  end if;
  if (select count(*) from public.conta_factura_correccion where company_id = v_e and mes = v_mes and serie = '1' and tipo = 'no_se_factura' and deshecho_at is null) <> 2
     or not exists (select 1 from public.conta_factura_correccion c join public.conta_cegid_incidencia i on i.company_id = c.company_id and i.gc_cobro_id = c.clave
                     where c.company_id = v_e and c.mes = v_mes and c.serie = '1' and c.tipo = 'no_se_factura' and c.deshecho_at is null
                       and c.cliente = 1008 and i.cliente = 1008 and round(i.total * 100) = 6000 and i.retirada_at is null)
     or not exists (select 1 from public.conta_factura_correccion c join public.conta_cegid_incidencia i on i.company_id = c.company_id and i.gc_cobro_id = c.clave
                     where c.company_id = v_e and c.mes = v_mes and c.serie = '1' and c.tipo = 'no_se_factura' and c.deshecho_at is null
                       and c.cliente = 1266 and i.cliente = 1266 and round(i.total * 100) = 100000 and i.retirada_at is null) then
    raise exception 'A20g · 0800: las líneas «No se factura» de la serie 1 no son las dos medidas (1008 · 60,00 y 1266 · 1.000,00): PARA.';
  end if;
  if exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_e and i.mes = '2026-11' and i.serie = '1' and i.cliente = 1008
               and i.estado in ('mandando', 'mandada') and i.retirada_at is null and i.numero_factura is null
               and not exists (select 1 from public.conta_factura_correccion c where c.company_id = v_e and c.clave = i.gc_cobro_id and c.deshecho_at is null and c.tipo = 'no_se_factura')) then
    raise exception 'A20g · 0800: el 1008 tiene otra línea viva en noviembre: tiene factura. PARA.';
  end if;
  if (select coalesce(sum(round(i.total * 100)), 0) from public.conta_cegid_incidencia i where i.company_id = v_e and i.mes = '2026-11' and i.serie = '1' and i.cliente = 1266
        and i.estado in ('mandando', 'mandada') and i.retirada_at is null and i.numero_factura is null
        and not exists (select 1 from public.conta_factura_correccion c where c.company_id = v_e and c.clave = i.gc_cobro_id and c.deshecho_at is null and c.tipo = 'no_se_factura')) <> 28400 then
    raise exception 'A20g · 0800: lo que se factura al 1266 no son 284,00 €: PARA.';
  end if;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_at is null and estado = 'bien' and round(total * 100) = 6000) <> 1
     or (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_at is null) <> 1 then
    raise exception 'A20g · 0800: el 1008 no tiene una sola revisión viva «bien» de 60,00 €: PARA.';
  end if;
  select * into r1266 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1266 and sustituido_at is null;
  if r1266.id is null or r1266.estado <> 'bien' or round(r1266.total * 100) <> 128400
     or (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1266 and sustituido_at is null) <> 1 then
    raise exception 'A20g · 0800: el 1266 no tiene una sola revisión viva «bien» de 1.284,00 €: PARA.';
  end if;
  select count(*), coalesce(sum(total), 0) into v_n, v_c from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null and estado = 'bien';
  if v_n <> 204 or round(v_c * 100) <> 2599181 then
    raise exception 'A20g · 0800: las revisiones vivas de la serie 1 no son 204 · 25.991,81 (% · %): PARA.', v_n, v_c;
  end if;

  -- 1 · El 1008: sin factura.
  update public.conta_factura_revision set sustituido_at = now(), sustituido_por = v_marca, sustituido_por_id = null
   where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1008 and sustituido_at is null;
  -- 2 · El 1266: la misma revisión, con el total de su factura.
  update public.conta_factura_revision set sustituido_at = now(), sustituido_por = v_marca, sustituido_por_id = null where id = r1266.id;
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, frase, quien, quien_id, at, por_decision, decision_at)
  values (r1266.account_id, v_e, v_mes, '1', 1266, 284.00, 'bien', r1266.frase, r1266.quien, r1266.quien_id, now(),
          left(coalesce(r1266.por_decision || ' · ', '') || 'sin el suplido de 1.000,00 € (A20g)', 500), r1266.decision_at);
  -- 3 · El visto bueno de la serie 1: el mismo, sin lo que no se factura.
  update public.conta_factura_visto_bueno set sustituido_at = now(), sustituido_por = v_marca, sustituido_por_id = null where id = v_vb.id;
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien, quien_id)
  values (v_acc, v_e, v_mes, '1', 24931.81, 203, v_quien, v_vb.quien_id);

  -- Al acabar: revisiones y visto bueno, iguales a lo que se emite.
  select count(*), coalesce(sum(total), 0) into v_n, v_c from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null and estado = 'bien';
  if v_n <> 203 or round(v_c * 100) <> 2493181 then raise exception 'A20g · 0800: después, las revisiones vivas no son 203 · 24.931,81 (% · %): PARA.', v_n, v_c; end if;
  if (select count(*) from public.conta_factura_visto_bueno where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null and facturas = 203 and round(total * 100) = 2493181) <> 1 then
    raise exception 'A20g · 0800: después, el visto bueno vivo de la serie 1 no es 203 · 24.931,81: PARA.';
  end if;
  raise notice 'A20g · 0800: la serie 1 de noviembre, revisada y con visto bueno por lo que se factura: 203 facturas, 24.931,81 €.';
end $vb$;
