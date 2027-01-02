-- SAL3 · la vuelta atrás: las nueve funciones, como estaban, y fuera las cuatro nuevas. No toca ninguna fila.
select public._restaurar_funcion('public.conta_saldos_cuentas(uuid,date,date,boolean)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public._conta_grupo_entre(uuid,uuid,date,date)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public.conta_saldo_bancos(uuid,date)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public.bank_saldos_cuentas(uuid,date,text[])', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public.bank_saldo_diario(uuid,date,text)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public._bank_mes_estado(uuid,date)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public.conta_informe_cliente(uuid,date,text)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public._conta_informe_apuntes(uuid,date,date)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
select public._restaurar_funcion('public.conta_cierre_enlazar(uuid,uuid,uuid,uuid)', '20270102T0730_5ifkx2_sal3_saldos_que_vienen');
drop function if exists public._conta_que_se_suma(uuid, date);
drop function if exists public.conta_saldos_que_vienen(uuid, date, boolean, text);
drop function if exists public._conta_arranque(uuid, date);
drop function if exists public._conta_asientos_de_cierre(uuid);
notify pgrst, 'reload schema';
