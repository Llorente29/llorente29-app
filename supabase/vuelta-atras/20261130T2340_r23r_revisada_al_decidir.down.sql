-- supabase/vuelta-atras/20261130T2340_r23r_revisada_al_decidir.down.sql
--
-- Vuelta atrás de la 2340 (R23r): fuera los siete disparadores y las cuatro funciones. Las dos columnas son de la 2338
-- (su propia vuelta atrás).

drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cegid_incidencia;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_factura_correccion;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_factura_suplido;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_qbo_cambio_cliente;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cegid_atado;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cliente_union;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cobro_cliente;
drop function if exists public._conta_factura_revision_decision_tg();
drop function if exists public._conta_factura_revisar_por_decision(uuid, text, text, int);
drop function if exists public._conta_factura_decidida(uuid, text, text, int);
drop function if exists public._conta_quien_decidio(text, timestamptz, text);
