-- supabase/migrations/20270102T1900_3lkfl1_rec6_solo_para_medir.sql
--
-- REC6 · SOLO PARA MEDIR. No se fusiona ni se aplica: la tanda ensaya siempre en ROLLBACK, y sin nada pendiente no enseña los números de REC4 y REC5. Pone la misma nota a una tabla.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1900_3lkfl1_rec6_solo_para_medir.down.sql
set local lock_timeout = '5s';
comment on table public.conta_drive_compartida_busca is 'REC5 · La búsqueda de las carpetas que los clientes comparten con el despacho. Solo lee Drive.';
