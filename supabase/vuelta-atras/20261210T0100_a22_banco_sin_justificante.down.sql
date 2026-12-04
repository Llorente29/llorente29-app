-- supabase/vuelta-atras/20261210T0100_a22_banco_sin_justificante.down.sql
-- A22 · vuelta atrás de la 0100: el cron, las nueve funciones y las cuatro tablas, fuera (con lo apuntado en ellas: las
-- decisiones de «no lleva factura», las reglas de la empresa, la tarea y los partes). No toca nada de lo que ya existía.
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-justificantes-despertar') then
      perform cron.unschedule('conta-justificantes-despertar');
    end if;
  end if;
end $$;
drop function if exists public.conta_justificantes_despertar();
drop function if exists public.conta_justificante_parte_guardar(uuid, date, jsonb);
drop function if exists public.conta_justificantes_empresas();
drop function if exists public.conta_justificante_correo_poner(uuid, text, text);
drop function if exists public.conta_justificante_tarea_poner(uuid, text, text, boolean, text);
drop function if exists public.conta_justificante_regla_poner(uuid, text, text, boolean, text);
drop function if exists public.conta_justificante_deshacer(uuid);
drop function if exists public.conta_justificante_no_lleva(uuid, text, text, text);
drop function if exists public.conta_banco_justificantes_datos(uuid, date, date);
drop table if exists public.conta_justificante_parte;
drop table if exists public.conta_justificante_tarea;
drop table if exists public.conta_justificante_regla;
drop table if exists public.conta_justificante_decision;
