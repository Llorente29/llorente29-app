-- supabase/vuelta-atras/20261217T2330_crmrepb_invitar_unir.down.sql
--
-- CRMREP B · Vuelta atrás de lo que añade la 2330. Va DESPUÉS de la de la 2335 (que deja de usar _conta_crm_unido_final).
-- sin prueba con datos: quita funciones nuevas; la tabla conta_crm_usuario_unido solo se quita si está vacía (si alguien
-- ya unió usuarios, se queda con su registro y se avisa: borrarla va en otro paso, a propósito).
-- Lo que hicieron los botones (usuarios invitados, uniones, tareas pasadas) se queda: son datos hechos a propósito.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid);
drop function if exists public.conta_crm_reparto_casar(uuid, text, uuid);
drop function if exists public.conta_crm_reparto_tras_invitar(uuid, uuid, text, text);
drop function if exists public.conta_crm_reparto_personas(uuid);
drop function if exists public._conta_crm_nombre_norma(text);
drop function if exists public._conta_crm_reparto_puede(uuid);
drop function if exists public._conta_crm_unido_final(uuid, uuid);
do $$
begin
  if exists (select 1 from public.conta_crm_usuario_unido) then
    raise notice 'CRMREP B · conta_crm_usuario_unido tiene filas: se queda (borrarla va en otro paso).';
  else
    drop table public.conta_crm_usuario_unido;
  end if;
end $$;
