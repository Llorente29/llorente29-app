-- supabase/vuelta-atras/20261226T2100_3b4gtr_alta_del_cliente_ganado.down.sql
-- Vuelta atrás del alta del cliente ganado. Se niega si algún cliente ha mandado ya su identificación o hay una cuota puesta por aquí: eso no se
-- borra con una vuelta atrás. Las altas vacías se van; los clientes y las tareas que crearon se quedan.
-- El almacén «conta-identificacion»: fuera su política y, si está vacío, el almacén (como en la REN14).
do $$ begin
  if exists (select 1 from public.conta_alta where datos is not null or cuota_at is not null and jsonb_array_length(cuota) > 0) or exists (select 1 from public.conta_alta_papel) then
    raise exception 'ALTA: hay clientes que ya se han identificado, o cuotas puestas. No se quita.';
  end if;
end $$;
drop trigger if exists conta_alta_al_presupuesto on public.conta_crm_presupuesto;
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists conta_alta_papel_leer on storage.objects;
  if exists (select 1 from storage.objects where bucket_id = 'conta-identificacion') then
    raise notice 'ALTA vuelta atrás: el almacén conta-identificacion tiene ficheros y se queda (sin política). Se vacía con la API de storage.';
  else
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.buckets where id = 'conta-identificacion';
    perform set_config('storage.allow_delete_query', 'false', true);
  end if;
end $$;
drop function if exists public.conta_alta_enlace_nuevo(uuid);
drop function if exists public.conta_alta_cuota(uuid, boolean);
drop function if exists public.conta_alta_decidir(uuid, text, jsonb);
drop function if exists public.conta_alta_comprobar(uuid, text, text);
drop function if exists public.conta_alta_papel_visto(uuid);
drop function if exists public.conta_alta_de_cliente(uuid, uuid);
drop function if exists public._conta_alta_suya(uuid);
drop function if exists public.conta_alta_enviar(uuid, jsonb, text, boolean, text, text);
drop function if exists public.conta_alta_papel_quitar(uuid, uuid);
drop function if exists public.conta_alta_papel_subido(uuid, uuid, text, bigint);
drop function if exists public.conta_alta_papel_de(uuid, uuid);
drop function if exists public.conta_alta_papel_pedir(uuid, text, text, text, bigint);
drop function if exists public._conta_alta_viva(uuid);
drop function if exists public.conta_alta_entrar(text);
drop function if exists public.conta_alta_enlace_de(text);
drop function if exists public._conta_alta_al_presupuesto();
drop function if exists public._conta_alta_empezar(uuid);
drop function if exists public._conta_alta_cuota_poner(uuid);
drop function if exists public._conta_alta_tareas_seguir(uuid, boolean);
drop function if exists public._conta_alta_tareas(uuid);
drop function if exists public._conta_alta_lineas(uuid, date);
drop function if exists public._conta_alta_apuntar(uuid, text);
drop function if exists public._conta_alta_cuentas();
drop function if exists public._conta_alta_puedo(uuid);
drop table if exists public.conta_alta_papel;
drop table if exists public.conta_alta;
do $$ begin
  if to_regclass('public.conta_acceso_recurso') is not null then delete from public.conta_acceso_recurso where recurso ~ '^conta_alta($|_(papel|entrar|enviar|enlace_de|enlace_nuevo|de_cliente|comprobar|decidir|cuota)($|_))'; end if;
end $$;
-- La función de antes (20261224T1100, EMB9), byte a byte, del respaldo que hizo la migración.
select public._restaurar_funcion('public.conta_crm_presupuesto_preparar_lineas(uuid,uuid,text,jsonb,text)', '20261226T2100_3b4gtr_alta_del_cliente_ganado');
