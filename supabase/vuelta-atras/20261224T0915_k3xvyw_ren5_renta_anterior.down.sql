-- supabase/vuelta-atras/20261224T0915_k3xvyw_ren5_renta_anterior.down.sql
-- Vuelta atrás de REN5: quitar como estaba, y fuera las rentas del año anterior (se vuelven a cargar de sus PDF). Las familias ya rellenadas se quedan.
select public._restaurar_funcion('public.conta_renta_quitar(uuid,uuid[])', '20261224T0915_k3xvyw_ren5_renta_anterior');
drop trigger if exists conta_renta_persona_rellenar on public.conta_renta_persona;
drop function if exists public._conta_renta_persona_rellenar();
drop function if exists public.conta_renta_anterior_cargar(uuid, jsonb);
drop function if exists public.conta_renta_anterior_mirar(uuid, integer, text[]);
drop function if exists public._conta_renta_anterior_valida(jsonb);
drop function if exists public._conta_renta_rellenar(uuid);
-- Quitar una tabla que apunta a accounts pide cerrarla: se pide antes, en el orden de siempre (traspaso de Renta).
lock table public.accounts in share row exclusive mode;
drop table if exists public.conta_renta_anterior;
delete from public.conta_acceso_recurso where recurso in ('conta_renta_anterior', 'conta_renta_anterior_mirar', 'conta_renta_anterior_cargar') and origen = 'regla';
