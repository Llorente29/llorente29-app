-- X39 · vuelta atrás de 20261202T1840: quita «cómo lleva ERP10 la contabilidad» (su función y su tabla). Todas las
-- empresas vuelven a salir con el plan general, como antes del X39.
drop function if exists public.conta_erp10_salida_modo_poner(uuid, text, text, jsonb, text);
drop table if exists public.conta_erp10_libro_ingresos;
