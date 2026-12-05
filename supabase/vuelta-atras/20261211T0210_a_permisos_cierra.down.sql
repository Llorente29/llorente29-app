-- Vuelta atrás de supabase/migrations/20261211T0210_a_permisos_cierra.sql: el disparador sin efecto (y fuera, si la
-- tabla no está ocupada), sin las piezas de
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
-- El disparador de user_profiles, SIN parar la API (segunda revisión, 05/12): «drop trigger» pide un cerrojo exclusivo de
-- user_profiles, que lee cada petición; en cola detrás de una consulta larga, pararía a todos detrás de él. Por eso:
--   1. Primero la función del disparador queda SIN EFECTO («return new»): desde aquí el disparador no hace nada, y
--      cambiar una función no coge ningún cerrojo de la tabla.
--   2. Después, quitar el disparador con lock_timeout de 300 ms y hasta tres intentos (un segundo entre intentos). Si la
--      tabla está ocupada las tres veces, se deja puesto (sin efecto) y se avisa: es el PASO A MANO de abajo.
create or replace function public._acc_perfil_guardado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  return new;   -- Vuelta atrás de la 0210: sin efecto.
end $$;
do $$
declare
  v_antes text := current_setting('lock_timeout');
  v_quitado boolean := false;
  v_intento int;
begin
  perform set_config('lock_timeout', '300ms', true);
  for v_intento in 1..3 loop
    begin
      drop trigger if exists acc_perfil_guardado on public.user_profiles;
      v_quitado := true;
    exception when lock_not_available then
      perform pg_sleep(1);
    end;
    exit when v_quitado;
  end loop;
  perform set_config('lock_timeout', v_antes, true);
  if v_quitado then
    drop function if exists public._acc_perfil_guardado();
  else
    -- PASO A MANO (desde psql, fuera de horas de pedidos, como única orden y repitiendo si dice «lock timeout»):
    --   set lock_timeout = '300ms'; drop trigger if exists acc_perfil_guardado on public.user_profiles;
    --   drop function if exists public._acc_perfil_guardado();
    raise warning 'user_profiles ocupada: el disparador acc_perfil_guardado se queda puesto, SIN EFECTO. Quítalo a mano (ver este fichero).';
  end if;
end $$;
drop procedure if exists public._acc_politicas_poner();
drop procedure if exists public._acc_politicas_quitar();
drop function if exists public._acc_politica_poner(text);
drop function if exists public._acc_politica_quitar(text);
select public._restaurar_funcion('public._conta_gestoria_puede(uuid)', '20261211T0210_a_permisos_cierra');
select public._restaurar_funcion('public.conta_impuesto_puede_ver(uuid)', '20261211T0210_a_permisos_cierra');
select public._restaurar_funcion('public.conta_impuesto_puede_gestionar(uuid)', '20261211T0210_a_permisos_cierra');
