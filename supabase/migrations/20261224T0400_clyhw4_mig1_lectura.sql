-- supabase/migrations/20261224T0400_clyhw4_mig1_lectura.sql
--
-- Provisional, para leer cómo está cada cliente que viene de ERP10. Solo un comentario; no va a main.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0400_clyhw4_mig1_lectura.down.sql
comment on table public.conta_drive_carpeta is
  'DRV1 · Carpeta de Google Drive de una empresa: conta-drive-gastos la recorre cada 15 min y lo nuevo entra por la puerta (canal drive). Nace apagada.';
