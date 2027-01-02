-- CLI29 · vuelta atrás: las dos funciones, como estaban, y fuera la nueva. El motor de antes vuelve a poner los estados en su siguiente pasada.
select public._restaurar_funcion('public.conta_crm_identidad_calcular(uuid)', '20270102T0400_x04hbn_clientes_transferencia');
select public._restaurar_funcion('public.conta_crm_clientes_lista(uuid)', '20270102T0400_x04hbn_clientes_transferencia');
drop function if exists public._conta_pagan_por_transferencia(uuid);
