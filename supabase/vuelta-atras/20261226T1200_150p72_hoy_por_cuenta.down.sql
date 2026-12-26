-- La vuelta atrás de 20261226T1200_150p72_hoy_por_cuenta: quita las dos funciones, que solo leen. La pantalla vuelve sola a
-- leer empresa a empresa. No hay datos que devolver.
drop function if exists public.conta_hoy_empresas(uuid, uuid[], timestamptz);
drop function if exists public._conta_hoy_facturas(uuid, uuid[], timestamptz);
