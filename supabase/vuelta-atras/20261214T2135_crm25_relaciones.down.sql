-- supabase/vuelta-atras/20261214T2135_crm25_relaciones.down.sql
--
-- CRM25 · Vuelta atrás de la 2135 (va después de la de la 2136): fuera las funciones y las dos tablas nuevas. Las
-- relaciones apuntadas y el rastro de las uniones se pierden. Las uniones YA HECHAS se quedan (son datos: la ficha que se
-- fue sigue archivada y sus fichas de Bitrix24 siguen en la que queda, como = 'a_mano'); para deshacer una, antes de esta
-- vuelta atrás, conta_crm_unir_deshacer.
-- sin prueba con datos: solo quita lo que añade la 2135 (tablas y funciones nuevas), sin tocar ninguna fila de antes; el ensayo de producción la pasa entera en ROLLBACK.
drop function if exists public.conta_crm_bandeja(uuid);
drop function if exists public._conta_crm25_lado(uuid, uuid, text);
drop function if exists public.conta_crm_relaciones_proponer(uuid);
drop function if exists public.conta_crm_duplicado_relacionar(uuid, uuid, text, numeric, text);
drop function if exists public.conta_crm_relacion_borrar(uuid, uuid);
drop function if exists public.conta_crm_relacion_decidir(uuid, uuid, boolean);
drop function if exists public.conta_crm_relacion_guardar(uuid, uuid, uuid, uuid, text, text, numeric, text);
drop function if exists public.conta_crm_duplicado_reabrir(uuid, uuid);
drop function if exists public.conta_crm_duplicado_descartar(uuid, uuid);
drop function if exists public.conta_crm_unir_deshacer(uuid, uuid);
drop function if exists public.conta_crm_unir(uuid, uuid, uuid, uuid);
drop function if exists public.conta_crm_unir_ver(uuid, uuid, uuid, uuid);
drop function if exists public._conta_crm25_unir(uuid, uuid, uuid, uuid, text);
drop function if exists public._conta_crm25_empresa(uuid, uuid, uuid);
drop function if exists public._conta_crm25_une(uuid);
drop function if exists public._conta_crm25_cambia(uuid);
drop table if exists public.conta_crm_union;
drop table if exists public.conta_crm_relacion;
