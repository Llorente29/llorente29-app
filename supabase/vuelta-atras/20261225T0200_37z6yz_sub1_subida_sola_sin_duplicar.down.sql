-- supabase/vuelta-atras/20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar.down.sql
--
-- SUB1 · Las empresas que encendió Sumied, como estaban; la traída de los libros, otra vez en «mirar»; y las funciones, como estaban.
-- Lo que ya haya subido a Cegid o entrado en Sumied se queda, con su vínculo.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'conta-erp10-subida-repasar';
  end if;
end $$;
update public.conta_alta_bloque_item i set estado = 'en_prueba', en_salida_en = null, cuadre_id = null, cuadre_estado = null, cuadre_diferencias = null, actualizado_en = now()
  from public.conta_erp10_salida_empresa z where z.subida_antes is not null and i.id = (z.subida_antes ->> 'en_prueba_item')::uuid and i.estado = 'en_salida';
delete from public.conta_erp10_libro_ingresos m using public.conta_erp10_salida_empresa z where z.company_id = m.company_id and not (z.subida_antes ->> 'libro')::boolean;
update public.conta_erp10_salida_empresa set encendida = (subida_antes ->> 'encendida')::boolean, recibidas_solas = (subida_antes ->> 'recibidas_solas')::boolean, libro_sola = (subida_antes ->> 'libro_sola')::boolean,
       desde = (subida_antes ->> 'desde')::date, en_prueba_item = (subida_antes ->> 'en_prueba_item')::uuid, cambiado_por = null, cambiado_por_nombre = 'vuelta atrás de SUB1', cambiado_en = now()
 where subida_antes is not null;
update public.conta_erp10_traida_libros_cuenta set modo = 'mirar', cambiado_por = null, cambiado_por_nombre = 'vuelta atrás de SUB1', cambiado_en = now() where modo = 'encendido';
select public._restaurar_funcion(f, '20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar') from unnest(array[
  'public._conta_traida_libros_parecido(uuid,text,jsonb,text[],uuid)', 'public.conta_erp10_traida_libros_meter(uuid,text,jsonb,jsonb,text[])', 'public._conta_traida_libros_vivas()',
  'public.conta_erp10_recibidas_pendientes(integer)', 'public.conta_erp10_recibidas_solas_poner(uuid,boolean)', 'public._conta_erp10_gastos_sin_entrar(interval)']) f;
drop function if exists public.conta_erp10_subida_repasar();
drop function if exists public._conta_erp10_subida_encender(uuid, text);
drop function if exists public._conta_erp10_subida_porque_no(uuid);
drop function if exists public._conta_erp10_recibida_duda(uuid);
drop function if exists public._conta_traida_libros_dudosa(uuid, text, jsonb, uuid);
drop function if exists public._conta_traida_libros_la_misma(uuid, text, jsonb);
drop function if exists public._conta_numero_corto(text, text);
alter table public.conta_erp10_traida_libros_cuenta drop column if exists subida;
alter table public.conta_erp10_salida_empresa drop column if exists subida_elegida, drop column if exists recibidas_solas_en, drop column if exists subida_antes;
