-- Vuelta atrás de T130: quita el cron, las funciones y las dos tablas. Los 130 que ya se hayan traído se quedan (son los que se presentaron): cada uno se deshace
-- en su pantalla con «Deshacer el presentado».
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$select cron.unschedule(jobname) from cron.job where jobname = 'conta-presentados-correo'$q$;
  end if;
end $$;
drop function if exists public._conta_presentados_correo_despertar();
drop function if exists public.conta_presentados_correo_buscar(uuid, date);
drop function if exists public.conta_presentados_correo_documento(uuid, text, text, integer);
drop function if exists public.conta_presentados_correo_guardar(uuid, jsonb);
drop function if exists public._conta_presentado_aplicar(uuid);
drop function if exists public.conta_presentados_correo_cerrar(uuid, text, text);
drop function if exists public.conta_presentados_correo_tomar();
drop function if exists public.conta_presentados_correo_apuntar(uuid, text[]);
drop table if exists public.conta_presentado_justificante;
drop table if exists public.conta_presentado_correo;
