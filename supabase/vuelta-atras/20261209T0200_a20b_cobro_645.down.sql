-- supabase/vuelta-atras/20261209T0200_a20b_cobro_645.down.sql
--
-- Vuelta atrás de la 0200 (A20b): todo EXACTAMENTE como estaba. Fuera la decisión de facturar que puso (la de su «quien» y su
-- tanda) y su línea, su pendiente otra vez abierto, el cobro como estaba (de conta_respaldo_a20b), fuera la ficha de cobro del 645 en QBO y
-- su apunte de «Atar», y fuera el respaldo. Si el cobro ya tiene una línea mandada, partes o líneas, o su decisión ya no es la que
-- dejó la 0200, PARA diciendo qué. Sin la empresa de QBO, solo quita el respaldo.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (01/12 y 03/12, A20b)';
  v_tanda constant text := '20261209T0200_a20b_cobro_645';
  v_clave constant text := 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  v_mov   constant uuid := '20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  v_pend  constant uuid := 'dc064a23-83c5-488b-8e3f-40a9b30a0208';
  v_p645  constant uuid := 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76';
  v_a jsonb; v_d int; v_p int; v_c int; v_f int;
begin
  if exists (select 1 from public.company where id = v_e) and exists (select 1 from public.conta_respaldo_a20b) then
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)
                 and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'A20b · 0200 vuelta atrás: el cobro % ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave
                 and not (decision = 'facturar' and cliente = 645 and concepto = '00016' and quien = v_quien and antes->>'tanda' = v_tanda)) then
      raise exception 'A20b · 0200 vuelta atrás: la decisión del cobro % ya no es la que dejó la 0200: no se pisa. PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave)
       or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave
                    and not (n = 1 and concepto = '00016' and cent = 10000 and precio = 82.6446 and quien = v_quien)) then
      raise exception 'A20b · 0200 vuelta atrás: el cobro % tiene partes o líneas que no puso la 0200: PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = v_clave and deshecho_at is null and resuelto_at is null) then
      raise exception 'A20b · 0200 vuelta atrás: el cobro % ya tiene otro pendiente abierto: PARA.', v_clave;
    end if;
    select antes into v_a from public.conta_respaldo_a20b where tabla = 'conta_banco_cobro' and fila = v_mov::text;
    if v_a is null then raise exception 'A20b · 0200 vuelta atrás: no está el respaldo del cobro: PARA.'; end if;

    delete from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave and quien = v_quien;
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
    delete from public.conta_cobro_cliente where company_id = v_e and party_id = v_p645 and codigo_cliente = 645 and updated_by_name = v_quien;
    get diagnostics v_f = row_count;
    delete from public.conta_cegid_atado where company_id = v_e and party_id = v_p645 and codigo = 645 and quien = v_quien;
    raise notice 'A20b · 0200 vuelta atrás: % decisión fuera, % pendiente otra vez abierto, % cobro como estaba, % ficha de cobro del 645 fuera.', v_d, v_p, v_c, v_f;
  end if;
end $vuelta$;
drop table if exists public.conta_respaldo_a20b;
