-- supabase/vuelta-atras/20261224T1000_19mokp_ren6_guia.down.sql
-- Vuelta atrás de REN6: fuera la guía. Se pierde quién estaba confirmado; las declaraciones y sus datos se quedan como están.
-- Quitar una tabla que apunta a otra pide cerrar la otra: se pide lo primero y del todo, para no cruzarse con quien esté guardando una renta.
lock table public.conta_renta_declaracion in access exclusive mode;
drop function if exists public.conta_renta_conocidos(uuid, integer);
drop function if exists public.conta_renta_sabe(uuid, integer);
drop function if exists public._conta_renta_anterior_resumen(public.conta_renta_anterior);
drop function if exists public.conta_renta_confirmar(uuid, uuid[], boolean);
drop table if exists public.conta_renta_confirmada;
delete from public.conta_acceso_recurso where recurso in ('conta_renta_confirmada', 'conta_renta_confirmar', 'conta_renta_sabe', 'conta_renta_conocidos', '_conta_renta_anterior_resumen') and origen = 'regla';
