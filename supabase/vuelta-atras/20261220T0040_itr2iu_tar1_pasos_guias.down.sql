-- supabase/vuelta-atras/20261220T0040_itr2iu_tar1_pasos_guias.down.sql
-- TAR1 · Devuelve a los pasos de las dos guías su texto y su fase de antes (desde tar1_punto_respaldo) y borra el respaldo.
set local lock_timeout = '20s';
update public.conta_crm_tarea_punto p
   set lista = r.lista, texto = r.texto, quien_texto = null, donde_texto = null, donde_ruta = null, rojo_si = null, a_clientes = false
  from public.tar1_punto_respaldo r where r.punto_id = p.id;
drop table if exists public.tar1_punto_respaldo;
