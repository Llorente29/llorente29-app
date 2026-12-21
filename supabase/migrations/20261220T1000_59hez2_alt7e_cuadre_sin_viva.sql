-- supabase/migrations/20261220T1000_59hez2_alt7e_cuadre_sin_viva.sql
-- cambia: public.conta_erp10_cuadre_por_cuadrar · prueba: supabase/staging/sql/20261220_alt7e_cuadre_sin_viva_prueba.sql
--
-- ALT7e (20/12) · El cuadre de la noche también para el autónomo sin ninguna actividad viva (el 841: su única actividad, de baja desde el
-- 30/04). Con #1443 la edge ya lo cuadra con su actividad principal de baja («Cuadrar ahora» lo hace), pero esta función, la que elige
-- las empresas de la noche, pedía una actividad VIVA con número de ERP10. Ahora basta una actividad con su número, viva o de baja.
-- Una función de LECTURA (STABLE, solo service_role), misma firma, sin tocar tablas ni filas; con su respaldo. Nada en el camino del pedido.

select public._respaldar_funcion('public.conta_erp10_cuadre_por_cuadrar(date)', '20261220T1000_59hez2_alt7e_cuadre_sin_viva');

create or replace function public.conta_erp10_cuadre_por_cuadrar(p_noche date default null)
returns table (company_id uuid, account_id uuid, codigo_erp10 text, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select p.company_id, p.account_id, p.codigo_erp10, p.intentos
    from public.conta_erp10_cuadre_pendientes(p_noche) p
   where public.cuenta_puede_salir(p.account_id)
     and (exists (select 1 from public.conta_erp10_libro_ingresos l where l.company_id = p.company_id and l.modo = 'libro_ingresos' and nullif(btrim(l.actividad), '') is not null)
          or (not exists (select 1 from public.conta_erp10_libro_ingresos l where l.company_id = p.company_id)
              and exists (select 1 from public.company_tax_profile t where t.company_id = p.company_id and t.account_id = p.account_id
                           and t.tax_regime in ('directa_normal', 'directa_simplificada'))
              and exists (select 1 from public.company_activity a where a.company_id = p.company_id and a.account_id = p.account_id
                           and a.erp10_number is not null)))
$$;

revoke all on function public.conta_erp10_cuadre_por_cuadrar(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_por_cuadrar(date) to service_role;
