-- supabase/vuelta-atras/20261218T2000_fd15_renta_ficha.down.sql
-- FD15 · Quita la función de lectura que añadió la 2000. No hay datos que perder: solo lee.
-- sin prueba con datos: solo quita lo nuevo (una función de lectura); el ensayo de la vuelta atrás la pasa y compara las cuentas.
drop function if exists public.conta_renta_ficha_cliente(uuid, uuid);
