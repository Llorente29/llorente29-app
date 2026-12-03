-- supabase/vuelta-atras/20261203T1010_a17b_contasimple_54.down.sql
--
-- Vuelta atrás de la 1010 (A17b): todo EXACTAMENTE como estaba. Fuera la corrección que puso (la de su «quien», su clave y sus
-- datos) y lo que su disparador escribió en conta_factura_revision en ese mismo instante: la revisión nueva de la serie 3 del 54
-- fuera y la que sustituyó, otra vez viva. Si la corrección ya está deshecha o cambiada, la línea ya tiene número de factura o
-- la factura se ha vuelto a revisar después, PARA diciendo qué. Sin la empresa de QBO, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO, revisión del 01/12 confirmada el 03/12 (tanda A17b)';
  v_clave constant text := 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3';
  v_mes   constant date := date '2026-11-01';
  v_at timestamptz; v_n int; v_r int; v_s int;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;

  select count(*), min(at) into v_n, v_at from public.conta_factura_correccion
   where company_id = v_e and clave = v_clave and quien = v_quien and tipo = 'no_se_factura' and mes = v_mes and cliente = 54 and serie = '3'
     and datos = jsonb_build_object('motivo', 'ya_facturado', 'factura', '2026/3/123') and deshecho_at is null;
  if v_n = 0 then
    if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave = v_clave and quien = v_quien) then
      raise exception 'A17b · 1010 vuelta atrás: la corrección de la 1010 ya no es la que dejó (deshecha o cambiada): PARA.';
    end if;
    raise notice 'A17b · 1010 vuelta atrás: no hay corrección de la 1010; nada que hacer.';
    return;
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and gc_cobro_id = v_clave and numero_factura is not null) then
    raise exception 'A17b · 1010 vuelta atrás: la línea % ya tiene número de factura: PARA.', v_clave;
  end if;
  if exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and at > v_at) then
    raise exception 'A17b · 1010 vuelta atrás: la factura de la serie 3 del 54 se ha vuelto a revisar después de la 1010: PARA.';
  end if;

  delete from public.conta_factura_correccion where company_id = v_e and clave = v_clave and quien = v_quien and deshecho_at is null;
  -- Solo si su disparador sustituyó una revisión en ese instante: entonces la viva de ese instante es la suya.
  v_r := 0;
  if exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54
               and sustituido_at = v_at and sustituido_por = 'Revisada al decidir') then
    delete from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and at = v_at and sustituido_at is null;
    get diagnostics v_r = row_count;
  end if;
  update public.conta_factura_revision set sustituido_por = null, sustituido_por_id = null, sustituido_at = null
   where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_at = v_at and sustituido_por = 'Revisada al decidir';
  get diagnostics v_s = row_count;
  raise notice 'A17b · 1010 vuelta atrás: corrección fuera; % revisión nueva fuera, % otra vez viva.', v_r, v_s;
end $vuelta$;
