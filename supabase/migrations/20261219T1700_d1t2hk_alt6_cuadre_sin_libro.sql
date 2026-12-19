-- supabase/migrations/20261219T1700_d1t2hk_alt6_cuadre_sin_libro.sql
-- cambia: public.conta_erp10_cuadre_pendientes · prueba: supabase/staging/sql/20261219_alt6_cuadre_sin_libro_prueba.sql
-- cambia: public.conta_erp10_cuadre_por_cuadrar · prueba: supabase/staging/sql/20261219_alt6_cuadre_sin_libro_prueba.sql
--
-- ALT6 · El cuadre nocturno también para los autónomos dados de alta desde ERP10 (el 22 y el 78), que no emiten desde Sumied y por eso
-- no tienen vínculos de salida ni fila de «libro de ingresos» en su Salida a ERP10. Dos funciones de LECTURA (STABLE, solo service_role),
-- misma firma, sin tocar tablas ni filas; con su respaldo (_respaldar_funcion). Nada en el camino del pedido.
--
--   conta_erp10_cuadre_pendientes: además de «tiene vínculos de salida en estimación» (Anny), vale «tiene documentos traídos de ERP10».
--   conta_erp10_cuadre_por_cuadrar: además del libro de ingresos con actividad (Anny), vale NO tener ninguna fila de libro, ser de
--     estimación directa y tener una actividad viva con su número de ERP10 (con una fila «plan general», una sociedad, no).
-- La edge conta-erp10-cuadre usa en ese caso la actividad principal viva (actividadDelCuadre, _shared/erp10CuadreSumied.ts).

select public._respaldar_funcion('public.conta_erp10_cuadre_pendientes(date)', '20261219T1700_d1t2hk_alt6_cuadre_sin_libro');
select public._respaldar_funcion('public.conta_erp10_cuadre_por_cuadrar(date)', '20261219T1700_d1t2hk_alt6_cuadre_sin_libro');

create or replace function public.conta_erp10_cuadre_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, codigo_erp10 text, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, s.codigo_erp10, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
   where s.encendida and coalesce(s.es_pruebas, false) = false and nullif(btrim(s.codigo_erp10), '') is not null
     and (exists (select 1 from public.conta_erp10_vinculo v where v.company_id = s.company_id and v.modo = 'estimacion')
          or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = s.company_id))
     and (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 3))
   order by s.company_id;
$$;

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
                           and a.erp10_number is not null and a.ended_on is null)))
$$;

revoke all on function public.conta_erp10_cuadre_pendientes(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_pendientes(date) to service_role;
revoke all on function public.conta_erp10_cuadre_por_cuadrar(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_por_cuadrar(date) to service_role;
