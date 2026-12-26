-- scripts/conta/produccion/cuentas/claude-project-thread-4hk4wy.sql
--
-- TIEMPOS · SOLO LEE. La tanda no toca ninguna tabla: cambia el cuerpo de compras_mirar (mismo resultado, mira primero a los
-- proveedores con compras abiertas). Mide lo que no crece solo: que la función sigue siendo una sola y con la misma firma.
select clave, valor from (
  -- quieta: es una función del catálogo, no una tabla de datos; solo cambia con una migración.
  select 1 o, 'compras_mirar existe, una sola' clave, case when count(*) = 1 then 'sí' else 'no' end valor
    from pg_proc where proname = 'compras_mirar' and pronamespace = 'public'::regnamespace
  union all
  -- quieta: ídem.
  select 2, 'compras_mirar devuelve jsonb y lee uuid', case when count(*) = 1 then 'sí' else 'no' end
    from pg_proc where proname = 'compras_mirar' and pronamespace = 'public'::regnamespace
     and prorettype = 'jsonb'::regtype and pg_get_function_identity_arguments(oid) = 'p_cuenta uuid'
) t order by o;
