-- scripts/conta/produccion/cuentas/m130d-documento-oficial.sql
--
-- M130d · El PDF oficial de un modelo presentado (1110) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1110 añade seis columnas con nulos y una función; no cambia ninguna fila. Se mide que los modelos no se mueven:
-- por cuenta (regla 9), cuántos hay por estado. Corte fijo: lo cambiado antes del 17/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || m.account_id || ' · modelos 130/131 ' || m.estado clave, count(*)::text valor
    from public.conta_modelo_fraccionado m where m.cambiado_en < timestamptz '2026-12-17 00:00:00+01' group by m.account_id, m.estado
) t order by o, clave;
