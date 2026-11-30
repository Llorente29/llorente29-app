-- supabase/vuelta-atras/20261130T2340_r23r_revisada_al_decidir.down.sql
--
-- Vuelta atrás de la 2340 (R23r): fuera los cuatro disparadores y las cuatro funciones. Las dos columnas se quedan si
-- alguna revisión ya las usa (la 2345 se deshace antes); si no, fuera también.

drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cegid_incidencia;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_factura_correccion;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_factura_suplido;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_qbo_cambio_cliente;
drop function if exists public._conta_factura_revision_decision_tg();
drop function if exists public._conta_factura_revisar_por_decision(uuid, text, text, int);
drop function if exists public._conta_factura_decidida(uuid, text, text, int);
drop function if exists public._conta_quien_decidio(text, timestamptz, text);
do $columnas$ begin
  if not exists (select 1 from public.conta_factura_revision where por_decision is not null or decision_at is not null) then
    alter table public.conta_factura_revision drop column if exists por_decision;
    alter table public.conta_factura_revision drop column if exists decision_at;
  end if;
end $columnas$;
