-- supabase/migrations/20261214T1348_num1_contadores_autonoma.sql
--
-- NUM1 · A (Julio, 14/12, urgente: la facturación de diciembre) · Los contadores de la autónoma, al día con lo que ERP10 ya
-- emitió en sus series. La empresa dc43e21d-2992-4eb3-a378-c867f86d6644 emite en Sumied con las series 1, 2 y 3
-- («{año}/{serie}/{número}»), y el número sale de customer_invoice_counter (last_number + 1). En ERP10 hay facturas de esas
-- series que no se hicieron en Sumied (fichero de «Exportación empresa», emitidas):
--   · 2026/1/632 (08/12): renumerada por Julio en ERP10 (antes era una 574 repetida);
--   · 2026/2/10 a 2026/2/19 (08/12): diez rectificativas en negativo;
--   · 2026/2/8 y 2026/2/9 (01/12): anuladas, a 0 €.
-- Medido en producción en solo lectura el 14/12 a las 13:40 (Madrid): serie 1 = 631, serie 2 = 9, serie 3 = 17 (2026). Con eso,
-- la próxima emisión sacaría la 2026/1/632 y la 2026/2/10: números repetidos.
--
-- Qué hace: serie 1 → 632 y serie 2 → 19, en 2026. Solo si el valor de ese momento es MENOR (si ya es mayor, no se toca y el
-- aviso lo dice). La serie 3, sin tocar. Ancla por company_id, series_code y fiscal_year, nunca por nombre (regla 9).
-- Es un update sobre lo que existe: pide «autorizo». Nada en el camino del pedido; en el de la facturación de esta empresa.
-- Vuelta atrás: supabase/vuelta-atras/20261214T1348_num1_contadores_autonoma.down.sql (cada contador al valor que tenía, solo si
-- sigue en el que deja esta migración: si ya se ha emitido con él, no se baja).

do $$
declare
  v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  r record; v_antes int; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'NUM1 · A: la empresa % no está en esta base; no se toca nada.', v_e;
    return;
  end if;
  for r in select * from (values ('1', 632), ('2', 19)) as x(serie, hasta) loop
    select last_number into v_antes from public.customer_invoice_counter
     where company_id = v_e and series_code = r.serie and fiscal_year = 2026 for update;
    if v_antes is null then
      raise notice 'NUM1 · A: la serie % de 2026 no tiene contador; no se toca (lo crea la primera emisión).', r.serie;
      continue;
    end if;
    update public.customer_invoice_counter set last_number = r.hasta
     where company_id = v_e and series_code = r.serie and fiscal_year = 2026 and last_number < r.hasta;
    get diagnostics v_n = row_count;
    if v_n = 1 then
      raise notice 'NUM1 · A: serie % de 2026: % → %. La próxima será la 2026/%/%.', r.serie, v_antes, r.hasta, r.serie, r.hasta + 1;
    else
      raise notice 'NUM1 · A: serie % de 2026 ya va por la % (no es menor que %): no se toca.', r.serie, v_antes, r.hasta;
    end if;
  end loop;
end $$;
