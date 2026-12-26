-- scripts/conta/produccion/cuentas/claude-project-thread-ab0z0s.sql
--
-- TIEMPOS · SOLO LEE. La tanda no toca ninguna tabla: cambia el cuerpo de conta_seleccion_empresas_de (mismo resultado; calcula
-- una vez los despachos míos en vez de fila a fila). Mide lo que no crece solo: que la función sigue siendo una sola y con la misma firma.
select clave, valor from (
  -- quieta: es una función del catálogo, no una tabla de datos; solo cambia con una migración.
  select 1 o, 'conta_seleccion_empresas_de existe, una sola' clave, case when count(*) = 1 then 'sí' else 'no' end valor
    from pg_proc where proname = 'conta_seleccion_empresas_de' and pronamespace = 'public'::regnamespace
  union all
  -- quieta: ídem.
  select 2, 'conta_seleccion_empresas_de devuelve jsonb y lee uuid', case when count(*) = 1 then 'sí' else 'no' end
    from pg_proc where proname = 'conta_seleccion_empresas_de' and pronamespace = 'public'::regnamespace
     and prorettype = 'jsonb'::regtype and pg_get_function_identity_arguments(oid) = 'p_despacho uuid'
) t order by o;
