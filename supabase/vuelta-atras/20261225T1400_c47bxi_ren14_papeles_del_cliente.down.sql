-- supabase/vuelta-atras/20261225T1400_c47bxi_ren14_papeles_del_cliente.down.sql
-- Vuelta atrás de REN14. Se niega si algún cliente ya ha contestado o subido un papel: eso no se borra con una vuelta atrás.
-- El almacén «conta-renta» se queda (vacío no molesta); se quita quién lo lee.
do $$ begin
  if exists (select 1 from public.conta_renta_respuesta) or exists (select 1 from public.conta_renta_papel) then
    raise exception 'REN14: hay clientes que ya han contestado o subido papeles. No se quita.';
  end if;
end $$;
lock table public.conta_renta_declaracion in access exclusive mode;
do $$ begin if to_regclass('storage.objects') is not null then drop policy if exists conta_renta_papel_leer on storage.objects; end if; end $$;
drop function if exists public.conta_renta_papel_visto(uuid);
drop function if exists public.conta_renta_respuesta_revisar(uuid, timestamptz, boolean);
drop function if exists public.conta_renta_enlaces(uuid, integer);
drop function if exists public.conta_renta_enlace_ver(uuid);
drop function if exists public.conta_renta_enlace_anular(uuid);
drop function if exists public.conta_renta_enlace_crear(uuid, boolean);
drop function if exists public._conta_renta_suya(uuid);
drop function if exists public.conta_renta_papel_quitar(uuid, uuid);
drop function if exists public.conta_renta_papel_subido(uuid, uuid, text, bigint);
drop function if exists public.conta_renta_papel_de(uuid, uuid);
drop function if exists public.conta_renta_papel_pedir(uuid, text, text, text, bigint);
drop function if exists public.conta_renta_enlace_guardar(uuid, jsonb, boolean);
drop function if exists public.conta_renta_enlace_entrar(text, text);
drop function if exists public._conta_renta_enlace_vivo(uuid);
drop function if exists public._conta_renta_clave(text);
drop table if exists public.conta_renta_papel;
drop table if exists public.conta_renta_respuesta;
drop table if exists public.conta_renta_enlace;
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_renta_enlace', 'conta_renta_respuesta', 'conta_renta_papel', 'conta_renta_papel_visto', 'conta_renta_respuesta_revisar', 'conta_renta_enlaces', 'conta_renta_enlace_ver', 'conta_renta_enlace_anular',
  'conta_renta_enlace_crear', '_conta_renta_suya', 'conta_renta_papel_quitar', 'conta_renta_papel_subido', 'conta_renta_papel_de', 'conta_renta_papel_pedir', 'conta_renta_enlace_guardar', 'conta_renta_enlace_entrar', '_conta_renta_enlace_vivo', '_conta_renta_clave');
