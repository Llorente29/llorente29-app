-- cambia: public.conta_crm_tarea_punto · prueba: supabase/staging/sql/20261220_tar1_pasos_datos_prueba.sql
-- supabase/migrations/20261220T0030_itr2iu_tar1_punto_datos.sql
--
-- TAR1 · Los pasos de una tarea pasan a ser datos: dónde (texto y ruta), «salta en rojo si», quién en texto y «va a clientes».
-- SOLO AÑADE columnas a conta_crm_tarea_punto (nulas o con valor por defecto). La fase es `lista` (ya existe).
-- No toca ninguna otra tabla, ninguna función ni el camino del pedido. Nada se envía a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261220T0030_itr2iu_tar1_punto_datos.down.sql

set local lock_timeout = '20s';

alter table public.conta_crm_tarea_punto
  add column if not exists donde_texto text,
  add column if not exists donde_ruta text,
  add column if not exists rojo_si text,
  add column if not exists quien_texto text,
  add column if not exists a_clientes boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'conta_crm_tarea_punto_donde_ruta_chk') then
    alter table public.conta_crm_tarea_punto
      add constraint conta_crm_tarea_punto_donde_ruta_chk check (donde_ruta is null or donde_ruta like '/%');
  end if;
end $$;

comment on column public.conta_crm_tarea_punto.donde_texto is 'TAR1 · Lo que se lee del sitio, p. ej. «Revisar el cobro › Pausar suscripciones».';
comment on column public.conta_crm_tarea_punto.donde_ruta is 'TAR1 · Ruta interna (empieza por /) a la pantalla del paso.';
comment on column public.conta_crm_tarea_punto.rojo_si is 'TAR1 · La frase que sigue a «Salta en rojo si…».';
comment on column public.conta_crm_tarea_punto.quien_texto is 'TAR1 · Quién, en texto, cuando no hay una sola persona (varias, o Claude).';
comment on column public.conta_crm_tarea_punto.a_clientes is 'TAR1 · El paso hace llegar algo a clientes: la fase pide el sí de una persona.';
