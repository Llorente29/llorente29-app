-- supabase/vuelta-atras/20261224T0900_k3xvyw_ren4_prerentas.down.sql
-- Vuelta atrás de REN4: las dos funciones como estaban, y fuera las pre-rentas (son estimaciones: se vuelven a calcular). Las declaraciones y los
-- datos que ya se pasaron de los libros se quedan.
select public._restaurar_funcion('public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb)', '20261224T0900_k3xvyw_ren4_prerentas');
select public._restaurar_funcion('public.conta_renta_quitar(uuid,uuid[])', '20261224T0900_k3xvyw_ren4_prerentas');
drop function if exists public.conta_renta_prerenta_guardar(uuid, bigint, integer, jsonb);
drop function if exists public.conta_renta_prerentas(uuid, integer);
drop function if exists public.conta_renta_prerenta_candidatos(uuid, integer);
-- Quitar una tabla que apunta a accounts pide cerrarla: se pide antes, en el orden de siempre (traspaso de Renta).
lock table public.accounts, public.conta_renta_declaracion in share row exclusive mode;
drop table if exists public.conta_renta_prerenta;
delete from public.conta_acceso_recurso where recurso in ('conta_renta_prerenta', 'conta_renta_prerentas', 'conta_renta_prerenta_guardar', 'conta_renta_prerenta_candidatos') and origen = 'regla';
