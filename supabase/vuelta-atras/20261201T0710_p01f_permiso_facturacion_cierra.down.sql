-- supabase/vuelta-atras/20261201T0710_p01f_permiso_facturacion_cierra.down.sql
--
-- Vuelta atrás de la 0710, en orden inverso: las cuatro funciones como estaban
-- (del respaldo, con su huella), el disparador fuera y el CHECK sin
-- 'facturacion'. Para antes si alguna persona ya tiene ese permiso: se le
-- quita (o se le cambia) a mano, con su administrador delante.
do $$ begin
  if exists (select 1 from public.user_profiles where role = 'facturacion') then
    raise exception 'VUELTA ATRÁS P01f: hay personas con «Facturación y cobros». Antes, quitarles ese permiso.';
  end if;
end $$;
select public._restaurar_funcion('public._conta_gestoria_puede(uuid)', '20261201T0710_p01f_permiso_facturacion_cierra');
select public._restaurar_funcion('public.current_user_ve_laboral(uuid)', '20261201T0710_p01f_permiso_facturacion_cierra');
select public._restaurar_funcion('public._conta_pago_de_la_cuenta(uuid)', '20261201T0710_p01f_permiso_facturacion_cierra');
select public._restaurar_funcion('public.current_user_account_ids()', '20261201T0710_p01f_permiso_facturacion_cierra');
drop trigger if exists p01f_perfil_guardado on public.user_profiles;
drop function if exists public._p01f_perfil_guardado();
alter table public.user_profiles drop constraint valid_role, add constraint valid_role check (role = any (array['admin', 'manager', 'worker']));
