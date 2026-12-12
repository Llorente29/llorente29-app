-- supabase/vuelta-atras/20261130T2330_r23q_dos_pagos_tarjeta_60.down.sql
--
-- Vuelta atrás de la 2330 (R23q): todo EXACTAMENTE como estaba. Fuera las 2 decisiones «paga_factura» que puso, y solo esas
-- (las de su «quien» y su tanda): antes no había ninguna decisión de estos dos pagos. Si un pago ya tiene una línea mandada,
-- o su decisión ya no es la que dejó la 2330, PARA diciendo qué. Sin la empresa de QBO, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (30/11, R23q)';
  v_tanda constant text := '20261130T2330_r23q_dos_pagos_tarjeta_60';
  r record; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;

  -- La guarda.
  for r in select * from (values
      ('tpv:2026-11-03T14:14:23Z|60.00', '1/2737',  872),
      ('tpv:2026-11-03T15:55:30Z|60.00', '1/2738', 1259)) x(clave, factura, cliente) loop
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23q · 2330 vuelta atrás: el pago % ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = r.clave
                 and not (decision = 'paga_factura' and factura = r.factura and cliente = r.cliente and quien = v_quien and antes->>'tanda' = v_tanda)) then
      raise exception 'R23q · 2330 vuelta atrás: la decisión del pago % ya no es la que dejó la 2330: no se pisa. PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = r.clave) then
      raise exception 'R23q · 2330 vuelta atrás: el pago % tiene partes que no puso la 2330: PARA.', r.clave;
    end if;
  end loop;

  delete from public.conta_banco_decision
   where company_id = v_e and quien = v_quien and antes->>'tanda' = v_tanda
     and clave in ('tpv:2026-11-03T14:14:23Z|60.00', 'tpv:2026-11-03T15:55:30Z|60.00');
  get diagnostics v_n = row_count;
  raise notice 'R23q · 2330 vuelta atrás: % decisiones fuera.', v_n;
end $vuelta$;
