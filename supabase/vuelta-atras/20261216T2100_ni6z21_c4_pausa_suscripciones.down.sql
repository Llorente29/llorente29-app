-- supabase/vuelta-atras/20261216T2100_ni6z21_c4_pausa_suscripciones.down.sql
--
-- C4 · La vuelta atrás de la 2100: fuera las seis funciones y las dos tablas. OJO: con las tablas se va el registro de
-- qué suscripciones pausó Sumied (y a quién se mandó el aviso del cambio); sin él, «Reanudar» no sabe cuáles son suyas.
-- Si ya se pausó alguna de verdad, antes de deshacer se reanudan desde la pantalla o se guarda una copia del registro.
-- La copia de las suscripciones (conta_gc_suscripcion) no se toca: la siguiente lectura de GoCardless la deja como esté.
drop function if exists public.conta_cobro_pausa_lista(uuid);
drop function if exists public.conta_cobro_pausa_ultimo(uuid, text[]);
drop function if exists public.conta_cobro_cambio_clientes(uuid);
drop function if exists public.conta_cobro_pausa_acabar(uuid, text, text, date, jsonb, text);
drop function if exists public.conta_cobro_pausa_empezar(uuid, text, text, jsonb, text, uuid);
drop table if exists public.conta_cobro_aviso_cambio;
drop table if exists public.conta_cobro_pausa;
drop function if exists public._conta_cobro_pausa_fija();
