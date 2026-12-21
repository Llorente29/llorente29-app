-- supabase/vuelta-atras/20261222T0030_ian1_conector_ia.down.sql
--
-- IAN1 · Vuelta atrás de la 0030: fuera las funciones y las tablas del conector de la IA. Se pierden las conexiones (cada
-- persona tendría que volver a dar permiso) y el rastro de lo preguntado: nacen con esta tanda. Nada más depende de ellas.
-- sin prueba con datos: la tanda crea sus propias tablas (no hay datos anteriores que conservar); probada en la base local bajando la 0030, subiéndola otra vez y repitiendo la prueba de staging en verde.
drop function if exists public.conta_crm_conector_buscar(uuid, text);
drop function if exists public.conta_crm_conector_ficha(uuid, uuid);
drop function if exists public.conta_cobro_conector_deuda(uuid, uuid);
drop function if exists public.conta_conector_resultado(bigint, boolean, integer);
drop function if exists public.conta_conector_apuntar(uuid, text, uuid);
drop function if exists public.conta_conector_entrar(text);
drop function if exists public.conta_conector_soltar(text);
drop function if exists public.conta_conector_renovar(uuid, text, text, text);
drop function if exists public.conta_conector_canjear(uuid, text, text, text, text, text);
drop function if exists public.conta_conector_autorizar(uuid, uuid, uuid, text, text, text);
drop function if exists public.conta_conector_registrar(text, text[]);
drop function if exists public.conta_conector_cortar(uuid, uuid, uuid);
drop function if exists public.conta_conector_encender(uuid, uuid, boolean);
drop function if exists public.conta_conector_estado(uuid, uuid);
drop function if exists public.conta_conector_app(uuid);
drop function if exists public.conta_conector_cuenta(uuid);
drop function if exists public.conta_conector_es_admin(uuid, uuid);
drop function if exists public.conta_conector_porque_no(uuid, uuid);
drop function if exists public.conta_conector_tope();
drop table if exists public.conta_conector_peticion;
drop table if exists public.conta_conector_llave;
drop table if exists public.conta_conector_codigo;
drop table if exists public.conta_conector_permiso;
drop table if exists public.conta_conector_cliente;
drop table if exists public.conta_conector_ajuste;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
