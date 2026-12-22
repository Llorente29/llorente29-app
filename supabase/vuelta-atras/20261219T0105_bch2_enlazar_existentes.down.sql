-- supabase/vuelta-atras/20261219T0105_bch2_enlazar_existentes.down.sql
--
-- BCH · Vuelta atrás del enlace de las conversaciones que ya existían: cada una apuntada en conta_crm_bch_cambio vuelve a
-- su cliente y su nombre de antes (sin cliente) y pierde la marca de revisar. Lo que el disparador de TAUTO encoló al
-- enlazarlas y siga pendiente sale de la cola (lo ya analizado se queda).
-- sin prueba con datos aparte: la prueba de staging de la tanda la ensaya.
set local lock_timeout = '5s';
delete from public.conta_crm_mensaje_analisis a
 using public.conta_crm_bch_cambio b
 where b.que = 'conversacion' and a.conversacion_id = b.id and a.account_id = b.account_id
   and a.estado = 'pendiente' and a.origen is null and a.creado_at = b.hecho_at;  -- encoladas en la misma transacción
-- El disparador de la 0100 no vuelve a enlazarlas mientras se deshace (solo en esta transacción).
select set_config('conta_crm.bch_sin_enlace', 'si', true);
update public.conta_crm_canal_conversacion c
   set cliente_party_id = b.cliente_party_id, cliente_nombre = b.cliente_nombre, cliente_revisar_at = null, cliente_candidatos = null
  from public.conta_crm_bch_cambio b
 where b.que = 'conversacion' and b.id = c.id and b.account_id = c.account_id;
delete from public.conta_crm_bch_cambio where que = 'conversacion';
