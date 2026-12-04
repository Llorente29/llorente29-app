-- supabase/vuelta-atras/20261209T0700_a20f_ficha_502.down.sql
--
-- Vuelta atrás de la 0700 (A20f): la fila de cobro del 502 en QBO, otra vez en la ficha de la sociedad, y la ficha fiscal del
-- titular, EXACTAMENTE como estaban (de conta_respaldo_a20f); fuera el «Atar» y los cambios de datos apuntados por la 0700.
-- Si alguna factura del 502 ya se ha emitido después, PARA. Sin la empresa de QBO o sin respaldo, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_soc   constant uuid := 'e89f74ef-98ff-4b1d-a4e1-783048fb7a37';
  v_tit   constant uuid := '8a87f966-11d3-433c-a46c-a3b6ff00851b';
  v_quien constant text := 'Julio Gª Colón (03/12, A20f)';
  v_cc jsonb; v_cf jsonb; v_lote uuid; v_at timestamptz; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  if to_regclass('public.conta_respaldo_a20f') is null then return; end if;
  select antes, at into v_cc, v_at from public.conta_respaldo_a20f where tabla = 'conta_cobro_cliente' and fila = v_soc::text;
  select antes into v_cf from public.conta_respaldo_a20f where tabla = 'customer_fiscal' and fila = v_tit::text;
  select fila::uuid into v_lote from public.conta_respaldo_a20f where tabla = 'lote';
  if v_cc is null then raise notice 'A20f · 0700 vuelta atrás: sin respaldo; nada que hacer.'; return; end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_tit and codigo_cliente = 502) then
    raise exception 'A20f · 0700 vuelta atrás: el 502 ya no está en la ficha del titular: PARA.';
  end if;
  if exists (select 1 from public.customer_invoice where party_id = v_tit and created_at > v_at) then
    raise exception 'A20f · 0700 vuelta atrás: ya hay facturas del titular emitidas después de la 0700: PARA.';
  end if;

  update public.conta_cobro_cliente set party_id = v_soc, updated_at = (v_cc->>'updated_at')::timestamptz, updated_by_name = v_cc->>'updated_by_name'
   where company_id = v_e and party_id = v_tit and codigo_cliente = 502;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A20f · 0700 vuelta atrás: % filas de cobro devueltas en vez de 1: PARA.', v_n; end if;
  update public.customer_fiscal f
     set legal_name = r.legal_name, fiscal_street = r.fiscal_street, fiscal_postal_code = r.fiscal_postal_code, fiscal_city = r.fiscal_city,
         fiscal_province = r.fiscal_province, ciudad_confirmada_at = r.ciudad_confirmada_at, ciudad_confirmada_por = r.ciudad_confirmada_por
    from jsonb_populate_record(null::public.customer_fiscal, v_cf) r
   where f.party_id = v_tit;
  delete from public.conta_cegid_atado where company_id = v_e and party_id = v_tit and codigo = 502 and quien = v_quien;
  delete from public.conta_cliente_dato_cambio where lote = v_lote;
  delete from public.conta_respaldo_a20f;
  raise notice 'A20f · 0700 vuelta atrás: el 502, otra vez en la ficha de la sociedad; la ficha del titular, como estaba.';
end $vuelta$;
-- La tabla de respaldo la creó la tanda: fuera, para que todo quede como estaba.
drop table if exists public.conta_respaldo_a20f;
