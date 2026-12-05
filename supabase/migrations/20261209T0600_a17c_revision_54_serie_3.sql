-- supabase/migrations/20261209T0600_a17c_revision_54_serie_3.sql
--
-- A17c · La revisión «bien» de la factura de Contasimple (serie 3) del cliente 54 de noviembre queda sustituida: esa factura
-- ya no existe. La A17b (1010, 03/12) dijo que su única línea (24,20 €) ya está en la 2026/3/123, y su disparador
-- (_conta_factura_revision_decision_tg) la apuntó como «revisada al decidir», viva y «bien». Así la serie 3 tiene 11 revisiones
-- vivas «bien» (508,20 €) y Contasimple solo 10 facturas (484,00 €): «Todo correcto» para con «hay 11 marcadas como bien, de 10»
-- (03/12, 17:06) y QBO no puede dar el visto bueno de la serie 3 ni emitir.
-- Cambio de datos: una fila (sustituido_at/sustituido_por de esa revisión), como queda una revisión que otra sustituye.
-- No toca las correcciones, ni lo mandado a Cegid, ni las decisiones, ni el visto bueno de la serie 1. No manda ni emite.
--
-- Guarda, antes de escribir nada: hay exactamente una revisión viva de la serie 3 del 54 en noviembre, «bien», de 24,20 €;
-- la corrección de la A17b sigue viva (no_se_factura, ya_facturado, 2026/3/123, de la línea mov:d026732c-…:l3); el 54 no tiene
-- otra línea viva de la serie 3 en noviembre sin número ni corrección, ni cuota de Contasimple cobrada por GoCardless en
-- noviembre (o sea: de verdad no tiene factura de Contasimple). Si algo no es así, PARA sin tocar nada.
-- Con ella: serie 3, 10 revisiones vivas «bien» por 484,00 €, igual que las 10 facturas de Contasimple del mes.
-- Lo que la deja posible (el disparador da por revisada una factura que la corrección hace desaparecer) va encolado aparte.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres (T11). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261209T0600_a17c_revision_54_serie_3.down.sql

do $revision$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_por   constant text := 'Ya no hay factura: su línea está en la 2026/3/123 (tanda A17c)';
  v_clave constant text := 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3';
  v_mes   constant date := date '2026-11-01';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A17c · 0600: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_at is null) <> 1
     or not exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_at is null
                      and estado = 'bien' and round(total * 100) = 2420) then
    raise exception 'A17c · 0600: la serie 3 del 54 no tiene exactamente una revisión viva «bien» de 24,20 €: PARA.';
  end if;
  if not exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave = v_clave and deshecho_at is null and tipo = 'no_se_factura'
                   and mes = v_mes and cliente = 54 and serie = '3' and datos->>'motivo' = 'ya_facturado' and datos->>'factura' = '2026/3/123') then
    raise exception 'A17c · 0600: la corrección de la A17b (ya facturado en la 2026/3/123) no está viva: PARA.';
  end if;
  if exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_e and i.mes = '2026-11' and i.serie = '3' and i.cliente = 54
               and i.estado in ('mandando', 'mandada') and i.numero_factura is null and i.retirada_at is null
               and not exists (select 1 from public.conta_factura_correccion c where c.company_id = v_e and c.clave = i.gc_cobro_id and c.deshecho_at is null
                                 and c.tipo = 'no_se_factura')) then
    raise exception 'A17c · 0600: el 54 tiene otra línea viva de la serie 3 en noviembre: tiene factura de Contasimple. PARA.';
  end if;
  if exists (select 1 from public._conta_qbo_contasimple_cobros(v_e, '2026-11') c where c.cliente = 54) then
    raise exception 'A17c · 0600: el 54 tiene una cuota de Contasimple cobrada por GoCardless en noviembre: tiene factura. PARA.';
  end if;

  update public.conta_factura_revision set sustituido_at = now(), sustituido_por = v_por, sustituido_por_id = null
   where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_at is null;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A17c · 0600: % revisiones cambiadas en vez de 1: PARA.', v_n; end if;
  raise notice 'A17c · 0600: la revisión de la factura de Contasimple del 54 (que ya no existe) queda sustituida.';
end $revision$;
