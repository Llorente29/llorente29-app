-- Vuelta atrás de QF2c: quita el cron y la función del remate, la puerta de la vuelta sola y la columna de quién firma. QF2b queda igual.
-- sin prueba con datos: solo quita lo que añadió (dos funciones nuevas, un cron nuevo y una columna vacía); ensayada en la ensayo-vuelta-atras del workflow.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-qbo-emitir-solo-remate') then
    perform cron.unschedule('conta-qbo-emitir-solo-remate');
  end if;
end $$;
drop function if exists public.conta_qbo_solo_rematar_despertar(timestamptz);
drop function if exists public.conta_qbo_solo_como(uuid, text, jsonb);
alter table public.conta_qbo_solo drop column if exists actuar_como;
