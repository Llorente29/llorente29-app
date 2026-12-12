-- supabase/vuelta-atras/20261203T0910_a17_pago_1_2746.down.sql
--
-- Vuelta atrás de la 0910 (A17): todo EXACTAMENTE como estaba. Fuera la decisión «paga_factura» que puso (la de su «quien» y
-- su tanda; antes el cobro no tenía ninguna) y su pendiente, otra vez abierto (sin resuelto). Si el cobro ya tiene una línea
-- mandada, partes, o su decisión ya no es la que dejó la 0910, PARA diciendo qué. Sin la empresa de QBO, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (01/12 y 03/12, A17)';
  v_tanda constant text := '20261203T0910_a17_pago_1_2746';
  v_clave constant text := 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8';
  v_mov   constant uuid := '279a729e-320c-48a2-a66c-8465b2a6fbc8';
  v_d int; v_p int;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;

  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)
               and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'A17 · 0910 vuelta atrás: el cobro % ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave
               and not (decision = 'paga_factura' and factura = '1/2746' and cliente = 159 and quien = v_quien and antes->>'tanda' = v_tanda)) then
    raise exception 'A17 · 0910 vuelta atrás: la decisión del cobro % ya no es la que dejó la 0910: no se pisa. PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave) then
    raise exception 'A17 · 0910 vuelta atrás: el cobro % tiene partes que no puso la 0910: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null) then
    raise exception 'A17 · 0910 vuelta atrás: el cobro % ya tiene otro pendiente abierto: PARA.', v_clave;
  end if;

  delete from public.conta_banco_decision where company_id = v_e and clave = v_clave and quien = v_quien and antes->>'tanda' = v_tanda;
  get diagnostics v_d = row_count;
  update public.conta_factura_pendiente set resuelto_por = null, resuelto_por_id = null, resuelto_at = null, resuelto_mes = null
   where company_id = v_e and clave = v_clave and resuelto_por = v_quien;
  get diagnostics v_p = row_count;
  raise notice 'A17 · 0910 vuelta atrás: % decisión fuera, % pendiente otra vez abierto.', v_d, v_p;
end $vuelta$;
