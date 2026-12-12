-- supabase/migrations/20261203T1010_a17b_contasimple_54.sql
--
-- A17b · La línea de Contasimple (serie 3, 24,20 €) del cobro del 13/11 del cliente 54 no se factura: ya está en la 2026/3/123
-- (14/10, 24,20 €), que ese cobro paga (revisión de QBO del 01/12, confirmada el 03/12). Cambio de datos: una fila.
-- No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite, no toca lo mandado (conta_cegid_incidencia).
--
-- Es lo mismo que guarda «Revisar las facturas» con «No se factura › Ya estaba facturado» (conta_factura_correccion_guardar),
-- con el mismo formato que la guardada en pantalla el 03/12 para el 1008 (tipo no_se_factura, datos {motivo, factura}); va por
-- tanda porque la factura de Contasimple no tiene «Corregir» en pantalla. Con ella:
--   · la serie 3 del mes (conta_qbo_contasimple_del_mes) ya no lleva esa línea: el 54 no tiene factura de Contasimple
--     (11 → 10 facturas; 508,20 → 484,00 €); su factura de la serie 1 sigue con sus 314,60 € (121,00 + 193,60);
--   · la relación del mes cuenta esos 24,20 € en «Pagos de facturas que ya existían», como 2026/3/123;
--   · su disparador (conta_r23r_revisada_al_decidir) apunta la factura de la serie 3 del 54 como «revisada al decidir».
--
-- Guarda, antes de escribir nada: la línea existe una sola vez, mandada, del 54, serie 3, 24,20 €, del cobro del 13/11, sin
-- retirar y sin número de factura; no tiene ninguna corrección viva; la 3/123 existe una sola vez, de 2026, del 54, del 14/10,
-- por 24,20 €, y nadie la paga ya (ni decisión, ni parte, ni otra corrección «ya facturado»); la factura de la serie 3 del 54
-- tiene como mucho una revisión viva. Si algo no es así, PARA sin tocar nada.
-- La relación sigue cuadrando: lo cobrado no cambia; 24,20 € de «factura nueva» a «factura que ya existe» (medido el 03/12
-- con la 0910 y la corrección del 1008 aplicadas: existente 3.375,77 (17) → 3.399,97 (18); nueva 24.256,21 → 24.232,01).
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261203T1010_a17b_contasimple_54.down.sql

do $contasimple$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO, revisión del 01/12 confirmada el 03/12 (tanda A17b)';
  v_clave constant text := 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3';
  v_mes   constant date := date '2026-11-01';
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A17b · 1010: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  if (select count(*) from public.conta_cegid_incidencia i where i.company_id = v_e and i.gc_cobro_id = v_clave) <> 1
     or not exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_e and i.gc_cobro_id = v_clave and i.mes = '2026-11' and i.cliente = 54
                      and i.serie = '3' and i.estado = 'mandada' and round(i.total * 100) = 2420 and i.retirada_at is null and i.numero_factura is null
                      and i.origen_clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931') then
    raise exception 'A17b · 1010: la línea % no es la de Contasimple del 54 (24,20 €, mandada, sin retirar) medida el 03/12: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave = v_clave and deshecho_at is null) then
    raise exception 'A17b · 1010: la línea % ya tiene una corrección viva: no se pisa. PARA.', v_clave;
  end if;
  if (select count(*) from public.conta_cegid_factura f where f.company_id = v_e and f.serie || '/' || f.codigo = '3/123') <> 1
     or not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = '3/123'
                      and f.cliente = 54 and f.fecha_cegid = 20261014 and round(f.total * 100) = 2420) then
    raise exception 'A17b · 1010: la 3/123 de Cegid no es la de 2026 del 54, del 14/10, por 24,20 €: PARA.';
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and decision = 'paga_factura' and factura = '3/123')
     or exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and factura = '3/123')
     or exists (select 1 from public.conta_factura_correccion where company_id = v_e and tipo = 'no_se_factura' and deshecho_at is null
                  and datos->>'motivo' = 'ya_facturado' and datos->>'factura' in ('3/123', '2026/3/123')) then
    raise exception 'A17b · 1010: la 3/123 ya la paga otro cobro u otra línea: PARA.';
  end if;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_at is null) > 1 then
    raise exception 'A17b · 1010: la factura de la serie 3 del 54 tiene más de una revisión viva: PARA.';
  end if;

  -- La corrección, como la guarda la pantalla.
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id)
  values (v_acc, v_e, v_mes, 54, '3', v_clave, 'no_se_factura', jsonb_build_object('motivo', 'ya_facturado', 'factura', '2026/3/123'), v_quien, null);
  raise notice 'A17b · 1010: la línea de Contasimple del 54 (24,20 €) no se factura: ya está en la 2026/3/123.';
end $contasimple$;
