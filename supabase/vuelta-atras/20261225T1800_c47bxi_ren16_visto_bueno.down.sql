-- supabase/vuelta-atras/20261225T1800_c47bxi_ren16_visto_bueno.down.sql
-- Vuelta atrás de REN16. Se niega si ya se le ha enseñado una renta a alguien: lo que un cliente ha aprobado no se borra con una vuelta atrás.
do $$ begin
  if exists (select 1 from public.conta_renta_visto) then raise exception 'REN16: ya hay rentas enseñadas a clientes. No se quita.'; end if;
end $$;
lock table public.conta_renta_declaracion in access exclusive mode;
drop function if exists public.conta_renta_enlace_contestar(uuid, uuid, text);
drop function if exists public.conta_renta_enlace_visto(uuid);
drop function if exists public.conta_renta_vistos(uuid, integer);
drop function if exists public.conta_renta_visto_retirar(uuid);
drop function if exists public.conta_renta_visto_poner(uuid, bigint, bigint, text);
drop function if exists public._conta_renta_visto_dar(public.conta_renta_visto);
drop table if exists public.conta_renta_visto;
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_renta_visto', 'conta_renta_visto_poner', 'conta_renta_visto_retirar', 'conta_renta_vistos', 'conta_renta_enlace_visto', 'conta_renta_enlace_contestar', '_conta_renta_visto_dar');
