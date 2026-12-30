-- supabase/migrations/20261230T2200_d6f82e_ret4_base_de_la_retencion.sql
--
-- RET4 · LA RETENCIÓN SOBRE PARTE DE LA BASE, EN LAS SOCIEDADES. La asesoría lleva retención y sus extras no: la línea del asiento guarda la base que retiene
-- (journal_line.withholding_base), pero lo que se lee para subir la factura a ERP10 no la decía, y se paraba («La retención no es un tanto por ciento entero de la base»).
-- Ahora cada línea lleva también su baseRetencion. Solo lee: no toca ninguna fila ni pide nada a ERP10. La función de antes no la mira, así que por sí sola no cambia nada.
-- En autónomos ya va así (RET3). Nada en el camino del pedido.
--
-- cambia: public.conta_erp10_recibidas_por_salir(uuid, date) · prueba: supabase/staging/sql/20261230_d6f82e_ret4_base_de_la_retencion_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261230T2200_d6f82e_ret4_base_de_la_retencion.down.sql
select public._respaldar_funcion('public.conta_erp10_recibidas_por_salir(uuid, date)', '20261230T2200_d6f82e_ret4_base_de_la_retencion');

do $$
declare
  d text := pg_get_functiondef('public.conta_erp10_recibidas_por_salir(uuid, date)'::regprocedure);
  v1 constant text := 'l.tax_base, l.vat_deductible, l.withholding_model,';
  v2 constant text := '''modeloRetencion'', l.withholding_model)';
begin
  if strpos(d, 'baseRetencion') > 0 then return; end if;   -- ya pasada
  if (length(d) - length(replace(d, v1, ''))) / length(v1) <> 1 or (length(d) - length(replace(d, v2, ''))) / length(v2) <> 1 then
    raise exception 'conta_erp10_recibidas_por_salir no es la medida: no se toca.' using errcode = 'P0001'; end if;
  d := replace(d, v1, 'l.tax_base, l.vat_deductible, l.withholding_model, l.withholding_base,');
  d := replace(d, v2, '''modeloRetencion'', l.withholding_model, ''baseRetencion'', l.withholding_base)');
  execute d;
end $$;
