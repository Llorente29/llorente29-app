-- Vuelta atrás de supabase/migrations/20261211T0210_a_permisos_cierra.sql: sin el disparador, sin las piezas de
-- acc_limite, y las tres funciones vuelven a su cuerpo de antes, byte a byte, desde su respaldo (_restaurar_funcion
-- comprueba la huella y borra el respaldo).
--
-- Las políticas acc_limite NO se quitan aquí: este fichero va en UNA transacción y quitarlas todas juntas cogería un
-- cerrojo exclusivo de cada tabla hasta el final. Se quitan antes, tabla a tabla, cada una en su transacción:
--   call public._acc_politicas_quitar();
-- Si queda alguna, este fichero para sin tocar nada (y dice cuántas).
do $$
declare n int;
begin
  select count(*) into n from pg_policies where schemaname = 'public' and policyname = 'acc_limite';
  if n > 0 then
    raise exception 'Quedan % políticas acc_limite. Antes: «call public._acc_politicas_quitar();» (tabla a tabla).', n
      using errcode = '55000';
  end if;
end $$;
drop trigger if exists acc_perfil_guardado on public.user_profiles;
drop function if exists public._acc_perfil_guardado();
drop procedure if exists public._acc_politicas_poner();
drop procedure if exists public._acc_politicas_quitar();
drop function if exists public._acc_politica_poner(text);
drop function if exists public._acc_politica_quitar(text);
select public._restaurar_funcion('public._conta_gestoria_puede(uuid)', '20261211T0210_a_permisos_cierra');
select public._restaurar_funcion('public.conta_impuesto_puede_ver(uuid)', '20261211T0210_a_permisos_cierra');
select public._restaurar_funcion('public.conta_impuesto_puede_gestionar(uuid)', '20261211T0210_a_permisos_cierra');
