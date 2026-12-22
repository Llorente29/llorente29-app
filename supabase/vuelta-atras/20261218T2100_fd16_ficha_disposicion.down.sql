-- supabase/vuelta-atras/20261218T2100_fd16_ficha_disposicion.down.sql
-- FD16 · Quita la función de guardar y la tabla de la disposición de la ficha. Se pierden las elecciones de los despachos
-- (qué secciones salen y su orden); la ficha vuelve a lo de serie. Ninguna otra tabla depende de ellas.
-- sin prueba con datos: solo quita lo nuevo (una función y una tabla que nadie más usa); el ensayo de la vuelta atrás la pasa y compara las cuentas.
drop function if exists public.conta_crm_ficha_disposicion_guardar(uuid, text, jsonb);
drop table if exists public.conta_crm_ficha_disposicion;
