-- supabase/vuelta-atras/20261216T0200_bancos_deshacer_contraasiento_misma_fecha.down.sql
--
-- Vuelta atrás de la 0200: bank_deshacer, desde su respaldo (la del R08: el contraasiento con la fecha de hoy). Los
-- contraasientos que ya se hicieron con la fecha del anulado se quedan como están (son validados).
select public._restaurar_funcion('public.bank_deshacer(uuid,text)', '20261216T0200_bancos_deshacer_contraasiento_misma_fecha');
