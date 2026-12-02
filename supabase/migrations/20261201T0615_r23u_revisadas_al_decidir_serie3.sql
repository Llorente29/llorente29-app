-- supabase/migrations/20261201T0615_r23u_revisadas_al_decidir_serie3.sql
--
-- R23u · Las facturas de Contasimple (serie 3) de noviembre de QBO cuyo cliente tiene una decisión sobre su ficha en el mes,
-- revisadas al decidir con la regla de la 2340 y lo que añade la 0610 (_conta_factura_revisar_por_decision), una a una. Cambio
-- de datos sobre lo que existe: SOLO con «autorizo». Solo escribe en conta_factura_revision (las de antes quedan sustituidas,
-- guardadas). No habla con Cegid, GoCardless ni Bitrix24; no manda ni emite.
--
-- Medido en SOLO LECTURA el 01/12: de las 11 de la serie 3, la 3/54 ya está revisada al decidir (la 2345, un cobro del banco);
-- de las 10 de GoCardless, con la regla de la 0610 (solo decisiones de una persona), 1: la 220 (atar la ficha al código,
-- Julio, 26/11). 24, 52 y 393 tenían «unir su GoCardless a la ficha» con fecha 01/12, pero lo firmó la sincronización de
-- GoCardless: no cuentan. Quedan sin revisar 24, 52, 97, 272, 393, 394, 535, 682 y 712. Para si escribe más de 1. Sin la empresa de QBO (staging), no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20261201T0615_r23u_revisadas_al_decidir_serie3.down.sql

do $serietres$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  r record; v_n int := 0; v_lista text[] := '{}';
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'R23u · 0615: sin la empresa de QBO, nada que hacer.';
    return;
  end if;
  for r in select distinct k.cliente from public._conta_qbo_contasimple_cobros(v_e, '2026-11') k where k.porque is null and k.cliente is not null order by 1 loop
    if public._conta_factura_revisar_por_decision(v_e, '2026-11', '3', r.cliente) then
      v_n := v_n + 1; v_lista := array_append(v_lista, '3/' || r.cliente);
    end if;
  end loop;
  if v_n > 1 then raise exception 'R23u · 0615: saldrían % revisadas al decidir en la serie 3 (medidas: 1). Algo es distinto de lo medido: PARA.', v_n; end if;
  raise notice 'R23u · 0615: % revisadas al decidir en la serie 3: %', v_n, array_to_string(v_lista, ', ');
end $serietres$;
