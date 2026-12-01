-- supabase/migrations/20261130T2345_r23r_revisadas_al_decidir_noviembre.sql
--
-- R23r · Las facturas de noviembre de QBO (series 1 y 3) cuyo cambio vino de una decisión, revisadas al decidir con la
-- regla de la 2340 (_conta_factura_revisar_por_decision), una a una. Cambio de datos sobre lo que existe: SOLO con
-- «autorizo». Solo escribe en conta_factura_revision (las de antes quedan sustituidas, guardadas). No habla con Cegid,
-- GoCardless ni Bitrix24; no manda ni emite.
--
-- Medido en SOLO LECTURA el 30/11: faltaban por revisar 20 (18 de la serie 1 en pantalla, la 1/968 que hoy no se enseña
-- por un céntimo y la 3/54). Las 20 vienen de decisiones: en la serie 1, 54, 194, 195, 508, 536, 726, 770, 780, 800, 821,
-- 826, 897, 968, 1006, 1266, 1271 y 1272 (una decisión del banco o de la tarjeta, «Cambiar el cliente», «Repartir un
-- cobro» o una corrección), la 3/54 (decisión del banco), y 725 y 1001 (decisiones sobre su ficha del 30/11: unir el
-- GoCardless a la ficha 725 en la tanda R23m; atar la 1001 y juntar sus dos fichas en la tanda R23n). No queda ninguna.
-- Para si escribe más de 25 (lo medido son 20): algo distinto de lo medido. Sin la empresa de QBO (staging), no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2345_r23r_revisadas_al_decidir_noviembre.down.sql

do $noviembre$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  r record; v_n int := 0; v_lista text[] := '{}';
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'R23r · 2345: sin la empresa de QBO, nada que hacer.';
    return;
  end if;
  for r in select distinct serie, cliente from public.conta_cegid_incidencia
            where company_id = v_e and mes = '2026-11' and estado in ('mandando', 'mandada', 'facturada') order by serie, cliente loop
    if public._conta_factura_revisar_por_decision(v_e, '2026-11', r.serie, r.cliente) then
      v_n := v_n + 1; v_lista := array_append(v_lista, r.serie || '/' || r.cliente);
    end if;
  end loop;
  if v_n > 25 then raise exception 'R23r · 2345: saldrían % revisadas al decidir (medidas: 20). Algo es distinto de lo medido: PARA.', v_n; end if;
  raise notice 'R23r · 2345: % revisadas al decidir: %', v_n, array_to_string(v_lista, ', ');
end $noviembre$;
