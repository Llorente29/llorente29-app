-- Vuelta atrás de supabase/migrations/20261211T0210_a_permisos_cierra.sql: sin el disparador ni las políticas acc_limite,
-- y las tres funciones vuelven a su cuerpo de antes, byte a byte, desde su respaldo.
drop trigger if exists acc_perfil_guardado on public.user_profiles;
drop function if exists public._acc_perfil_guardado();
do $$
declare t record;
begin
  for t in select tablename from pg_policies where schemaname = 'public' and policyname = 'acc_limite' loop
    execute format('drop policy acc_limite on public.%I', t.tablename);
  end loop;
end $$;
do $$
declare r record;
begin
  for r in select definicion from public.funcion_respaldo
            where migracion = '20261211T0210_a_permisos_cierra'
              and firma in ('public._conta_gestoria_puede(uuid)', 'public.conta_impuesto_puede_ver(uuid)', 'public.conta_impuesto_puede_gestionar(uuid)') loop
    execute r.definicion;
  end loop;
end $$;
