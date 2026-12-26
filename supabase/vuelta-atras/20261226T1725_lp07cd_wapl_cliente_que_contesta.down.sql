-- Vuelta atrás de la 20261226T1725 (WAPL). Va antes que la de la 1720. Las notas ya escritas en el historial se quedan.
drop trigger if exists conta_crm_canal_mensaje_wapl_enviado on public.conta_crm_canal_mensaje;
drop trigger if exists conta_crm_canal_mensaje_wapl_recibido on public.conta_crm_canal_mensaje;
drop function if exists public._conta_crm_wa_t_nota_cliente();
select public._restaurar_funcion('public._conta_crm_canal_ficha(uuid,text,text,text)', '20261226T1725_lp07cd_wapl_cliente_que_contesta');
