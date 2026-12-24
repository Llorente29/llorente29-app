-- supabase/migrations/20261224T2310_4ujgub_not2_permisos.sql
--
-- NOT2 · El buzón de notificaciones, en los permisos por perfil. Lo de «conta_cyn_» y «conta_msnotifica_» caía en la última regla
-- («el resto de Sumied», Contabilidad): quien solo lleva clientes no podría abrir el buzón ni apuntar la suya. Pasa a Despacho ›
-- Clientes, donde está su pantalla. Solo cambia algo a quien tiene un perfil con límites; los administradores siguen igual.
-- Después se vuelve a clasificar, que es lo que da entrada a las funciones nuevas de NOT1 y MSN1.
-- Vuelta atrás: supabase/vuelta-atras/20261224T2310_4ujgub_not2_permisos.down.sql
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, apartado, escribe_en, propia, por_que)
values (52, 'ambos', '^(conta_cyn|conta_msnotifica)_', 'despacho', 'clientes', null, true, 'el buzón de notificaciones de los clientes')
on conflict (orden, tipo) do nothing;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
