-- supabase/vuelta-atras/20261209T0300_a20c_cobro_542.down.sql
--
-- Vuelta atrás de la 0300 (A20c): todo EXACTAMENTE como estaba. Fuera la decisión de facturar que puso (la de su «quien» y su
-- tanda), su pendiente otra vez abierto, el cobro como estaba (de conta_respaldo_a20c) y fuera el respaldo. Si el cobro ya tiene
-- una línea mandada, partes o líneas, o su decisión ya no es la que dejó la 0300, PARA diciendo qué. Sin la empresa de QBO, solo
-- quita el respaldo.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (03/12, A20c)';
  v_tanda constant text := '20261209T0300_a20c_cobro_542';
  v_clave constant text := 'mov:60bdbe36-63bb-4563-b154-504ddccd6deb';
  v_mov   constant uuid := '60bdbe36-63bb-4563-b154-504ddccd6deb';
  v_pend  constant uuid := '3ba5770a-b4d7-467e-b9a4-719190bb33a8';
  v_a jsonb; v_d int; v_p int; v_c int;
begin
  if exists (select 1 from public.company where id = v_e) and exists (select 1 from public.conta_respaldo_a20c) then
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)
                 and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'A20c · 0300 vuelta atrás: el cobro % ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave
                 and not (decision = 'facturar' and cliente = 542 and concepto = '00001' and quien = v_quien and antes->>'tanda' = v_tanda)) then
      raise exception 'A20c · 0300 vuelta atrás: la decisión del cobro % ya no es la que dejó la 0300: no se pisa. PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave)
       or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave) then
      raise exception 'A20c · 0300 vuelta atrás: el cobro % tiene partes o líneas que no puso la 0300: PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null) then
      raise exception 'A20c · 0300 vuelta atrás: el cobro % ya tiene otro pendiente abierto: PARA.', v_clave;
    end if;
    select antes into v_a from public.conta_respaldo_a20c where tabla = 'conta_banco_cobro' and fila = v_mov::text;
    if v_a is null then raise exception 'A20c · 0300 vuelta atrás: no está el respaldo del cobro: PARA.'; end if;

    delete from public.conta_banco_decision where company_id = v_e and clave = v_clave and quien = v_quien and antes->>'tanda' = v_tanda;
    get diagnostics v_d = row_count;
    update public.conta_factura_pendiente set resuelto_por = null, resuelto_por_id = null, resuelto_at = null, resuelto_mes = null
     where id = v_pend and company_id = v_e and resuelto_por = v_quien;
    get diagnostics v_p = row_count;
    update public.conta_banco_cobro b set
        party_id = (v_a->>'party_id')::uuid, estado = v_a->>'estado', porque = v_a->>'porque', recargo = (v_a->>'recargo')::numeric, cobro = (v_a->>'cobro')::numeric,
        decidido_party = (v_a->>'decidido_party')::uuid, decidido_ninguno = (v_a->>'decidido_ninguno')::boolean, decidido_por = (v_a->>'decidido_por')::uuid,
        decidido_nombre = v_a->>'decidido_nombre', decidido_en = (v_a->>'decidido_en')::timestamptz
     where b.company_id = v_e and b.movement_id = v_mov;
    get diagnostics v_c = row_count;
    raise notice 'A20c · 0300 vuelta atrás: % decisión fuera, % pendiente otra vez abierto, % cobro como estaba.', v_d, v_p, v_c;
  end if;
end $vuelta$;
drop table if exists public.conta_respaldo_a20c;
