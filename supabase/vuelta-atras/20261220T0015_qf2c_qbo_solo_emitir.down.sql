-- Vuelta atrás de QF2c: quita la puerta de la vuelta sola y la columna de quién firma, y deja el despertar y el cron como en QF2b (solo 9:00).
-- sin prueba con datos: solo quita una función nueva y una columna vacía y repone el despertar y el cron de QF2b; ensayada en la ensayo-vuelta-atras del workflow.
drop function if exists public.conta_qbo_solo_como(uuid, text, jsonb);
alter table public.conta_qbo_solo drop column if exists actuar_como;

-- La de QF2b, restaurada byte a byte del respaldo.
select public._restaurar_funcion('public.conta_qbo_solo_despertar(timestamptz)', '20261220T0015_qf2c_qbo_solo_emitir');

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-qbo-emitir-solo') then perform cron.unschedule('conta-qbo-emitir-solo'); end if;
    perform cron.schedule('conta-qbo-emitir-solo', '0 7,8 * * *', $cron$select public.conta_qbo_solo_despertar()$cron$);
  end if;
end $$;
