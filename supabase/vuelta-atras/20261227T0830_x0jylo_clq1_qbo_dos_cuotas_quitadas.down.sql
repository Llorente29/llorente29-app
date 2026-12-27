-- supabase/vuelta-atras/20261227T0830_x0jylo_clq1_qbo_dos_cuotas_quitadas.down.sql
--
-- Vuelta atrás de la CLQ1: la cuota cerrada, abierta otra vez, y la quitada, repuesta con lo que guardó conta_gestoria_cambio. No toca GoCardless.
-- sin prueba con datos en staging (no tiene a QBO): se ensayó en local con los mismos ids.
set local lock_timeout = '20s';
do $$
declare v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_quien constant text := 'Quitada en GoCardless (Julio 25/12, CLQ1)'; v_fila jsonb;
begin
  update public.conta_linea set hasta = null, updated_by_name = null, updated_at = created_at
   where id = 'df8ad7af-98cc-4702-9624-3a93e301d28e' and company_id = v_qbo and updated_by_name = v_quien;
  if exists (select 1 from public.conta_linea where id = '29c77d7c-7ec7-4ac3-8fa0-7700bc9a65bf') then return; end if;
  -- La fila entera, como estaba antes de que esta tanda la firmara.
  select antes into v_fila from public.conta_gestoria_cambio
   where registro_id = '29c77d7c-7ec7-4ac3-8fa0-7700bc9a65bf' and accion = 'cambio' and tabla = 'conta_linea' and despues->>'updated_by_name' = v_quien;
  if v_fila is null then return; end if;
  insert into public.conta_linea select (jsonb_populate_record(null::public.conta_linea, v_fila)).*;
end $$;
