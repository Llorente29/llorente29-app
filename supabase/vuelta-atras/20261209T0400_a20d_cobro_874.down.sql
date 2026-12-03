-- supabase/vuelta-atras/20261209T0400_a20d_cobro_874.down.sql
--
-- Vuelta atrás de la 0400 (A20d): todo EXACTAMENTE como estaba. Fuera la línea que puso a la decisión del 874 y la decisión con
-- su texto y su «antes» de antes (de conta_respaldo_a20d); los dos cobros como estaban; fuera la ficha de cobro del 874 en QBO,
-- la del 1273 con su código de antes (ninguno), y sus apuntes de «Atar»; y fuera el respaldo. Si alguno de los dos cobros ya
-- tiene una línea mandada, o la decisión del 874 ya no es la que dejó la 0400, PARA diciendo qué. Sin la empresa de QBO, solo
-- quita el respaldo.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (03/12, A20d)';
  v_tanda constant text := '20261209T0400_a20d_cobro_874';
  v_clave constant text := 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0';
  v_mov   constant uuid := 'b400ea61-00ca-461a-ad6e-9e58d135f4a0';
  v_p874  constant uuid := '0923e5ab-c247-4ed9-9318-dc7e1d68e6f1';
  v_cl2   constant text := 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089';
  v_mov2  constant uuid := '11f66ee7-a01f-481f-8aae-63c772d1c089';
  v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
  v_d jsonb; v_k jsonb; v_a jsonb; v_l int; v_dd int; v_c int := 0; v_n int; v_f int; v_g int;
begin
  if exists (select 1 from public.company where id = v_e) and exists (select 1 from public.conta_respaldo_a20d) then
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and estado in ('mandando', 'mandada', 'facturada')
                 and (origen_clave in (v_clave, v_cl2) or gc_cobro_id like v_clave || '%' or gc_cobro_id like v_cl2 || '%' or movement_id in (v_mov, v_mov2))) then
      raise exception 'A20d · 0400 vuelta atrás: alguno de los dos cobros ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.';
    end if;
    if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = v_clave and decision = 'facturar' and cliente = 874
                     and concepto = '00010' and antes->>'tanda' = v_tanda) then
      raise exception 'A20d · 0400 vuelta atrás: la decisión del cobro % ya no es la que dejó la 0400: no se pisa. PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e and clave = v_clave)
       or exists (select 1 from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave
                    and not (n = 1 and concepto = '00010' and cent = 8680 and precio = 71.7355 and quien = v_quien)) then
      raise exception 'A20d · 0400 vuelta atrás: el cobro % tiene partes o líneas que no puso la 0400: PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p1273 and codigo_cliente is distinct from 1273)
       or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p874 and codigo_cliente is distinct from 874) then
      raise exception 'A20d · 0400 vuelta atrás: la ficha de cobro del 874 o la del 1273 ya no tienen el código que les puso la 0400: PARA.';
    end if;
    select antes into v_d from public.conta_respaldo_a20d where tabla = 'conta_banco_decision' and fila = v_clave;
    select antes into v_k from public.conta_respaldo_a20d where tabla = 'conta_cobro_cliente' and fila = v_p1273::text;
    if v_d is null or v_k is null or (select count(*) from public.conta_respaldo_a20d where tabla = 'conta_banco_cobro') <> 2 then
      raise exception 'A20d · 0400 vuelta atrás: falta algo del respaldo: PARA.';
    end if;

    -- La decisión del 874: sin la línea y con su texto y su «antes» de antes.
    delete from public.conta_banco_decision_linea where company_id = v_e and clave = v_clave and quien = v_quien;
    get diagnostics v_l = row_count;
    update public.conta_banco_decision set texto = v_d->>'texto', antes = v_d->'antes'
     where company_id = v_e and clave = v_clave and antes->>'tanda' = v_tanda;
    get diagnostics v_dd = row_count;
    -- Los dos cobros, como estaban.
    for v_a in select antes from public.conta_respaldo_a20d where tabla = 'conta_banco_cobro' loop
      update public.conta_banco_cobro b set
          party_id = (v_a->>'party_id')::uuid, estado = v_a->>'estado', porque = v_a->>'porque', recargo = (v_a->>'recargo')::numeric, cobro = (v_a->>'cobro')::numeric,
          decidido_party = (v_a->>'decidido_party')::uuid, decidido_ninguno = (v_a->>'decidido_ninguno')::boolean, decidido_por = (v_a->>'decidido_por')::uuid,
          decidido_nombre = v_a->>'decidido_nombre', decidido_en = (v_a->>'decidido_en')::timestamptz
       where b.company_id = v_e and b.movement_id = (v_a->>'movement_id')::uuid and b.movement_id in (v_mov, v_mov2);
      get diagnostics v_n = row_count;
      v_c := v_c + v_n;
    end loop;
    -- Las fichas de cobro: fuera la del 874; la del 1273, como estaba; y fuera sus apuntes de «Atar».
    delete from public.conta_cobro_cliente where company_id = v_e and party_id = v_p874 and codigo_cliente = 874 and updated_by_name = v_quien;
    get diagnostics v_f = row_count;
    update public.conta_cobro_cliente set codigo_cliente = (v_k->>'codigo_cliente')::int, updated_at = (v_k->>'updated_at')::timestamptz,
        updated_by_name = v_k->>'updated_by_name'
     where company_id = v_e and party_id = v_p1273 and codigo_cliente = 1273 and updated_by_name = v_quien;
    get diagnostics v_g = row_count;
    delete from public.conta_cegid_atado where company_id = v_e and quien = v_quien and ((party_id = v_p874 and codigo = 874) or (party_id = v_p1273 and codigo = 1273));
    raise notice 'A20d · 0400 vuelta atrás: % línea fuera, % decisión como estaba, % cobros como estaban, % ficha de cobro del 874 fuera, % del 1273 como estaba.', v_l, v_dd, v_c, v_f, v_g;
  end if;
end $vuelta$;
drop table if exists public.conta_respaldo_a20d;
