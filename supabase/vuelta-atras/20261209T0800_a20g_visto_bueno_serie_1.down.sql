-- supabase/vuelta-atras/20261209T0800_a20g_visto_bueno_serie_1.down.sql
--
-- Vuelta atrás de la 0800 (A20g): fuera el visto bueno y la revisión del 1266 que puso; el visto bueno y las revisiones del
-- 1008 y del 1266 que sustituyó, otra vez vivos. Si ya se ha emitido algo de la serie 1 de noviembre, PARA. Sin la empresa de QBO,
-- no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_mes   constant date := date '2026-11-01';
  v_marca constant text := 'Lo que se factura, sin lo que no se factura (tanda A20g)';
  v_quien constant text := 'Julio Gª Colón (visto bueno del 03/12, sin las 2 líneas que no se facturan · A20g)';
  v_at timestamptz;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  select min(sustituido_at) into v_at from public.conta_factura_visto_bueno where company_id = v_e and mes = v_mes and serie = '1' and sustituido_por = v_marca;
  if v_at is null then raise notice 'A20g · 0800 vuelta atrás: nada que deshacer.'; return; end if;
  if exists (select 1 from public.conta_factura_sumied_emitida where company_id = v_e and mes = '2026-11' and serie = '1') then
    raise exception 'A20g · 0800 vuelta atrás: ya hay facturas emitidas de la serie 1 de noviembre: PARA.';
  end if;
  if exists (select 1 from public.conta_factura_visto_bueno where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null and quien is distinct from v_quien) then
    raise exception 'A20g · 0800 vuelta atrás: el visto bueno vivo de la serie 1 ya no es el de la 0800: PARA.';
  end if;
  delete from public.conta_factura_visto_bueno where company_id = v_e and mes = v_mes and serie = '1' and sustituido_at is null and quien = v_quien;
  update public.conta_factura_visto_bueno set sustituido_at = null, sustituido_por = null, sustituido_por_id = null
   where company_id = v_e and mes = v_mes and serie = '1' and sustituido_por = v_marca;
  delete from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '1' and cliente = 1266 and sustituido_at is null
     and por_decision like '%(A20g)';
  update public.conta_factura_revision set sustituido_at = null, sustituido_por = null, sustituido_por_id = null
   where company_id = v_e and mes = v_mes and serie = '1' and cliente in (1008, 1266) and sustituido_por = v_marca;
  raise notice 'A20g · 0800 vuelta atrás: el visto bueno y las revisiones de antes, otra vez vivos.';
end $vuelta$;
