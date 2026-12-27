-- scripts/conta/produccion/cuentas/claude-project-thread-1c7u3c.sql
--
-- TIEMPOS · SOLO LEE. La tanda no toca ninguna tabla: cambia el cuerpo de conta_primer_dia_abierto (mismo resultado, sin recorrer días sin ejercicio).
select clave, valor from (
  -- quieta: es una función del catálogo, no una tabla de datos; solo cambia con una migración.
  select 1 o, 'conta_primer_dia_abierto existe, una sola' clave, case when count(*) = 1 then 'sí' else 'no' end valor
    from pg_proc where proname = 'conta_primer_dia_abierto' and pronamespace = 'public'::regnamespace
  union all
  -- quieta: ídem.
  select 2, 'conta_primer_dia_abierto devuelve date y lee (uuid, date)', case when count(*) = 1 then 'sí' else 'no' end
    from pg_proc where proname = 'conta_primer_dia_abierto' and pronamespace = 'public'::regnamespace
     and prorettype = 'date'::regtype and pg_get_function_identity_arguments(oid) = 'p_company uuid, p_fecha date'
) t order by o;
