-- supabase/vuelta-atras/20261219T1500_qfj6nv_cb3_arreglos_un_clic.down.sql
-- CB3 · vuelta atrás: la comprobación vuelve a la de CB1 desde su respaldo; fuera las funciones y la tabla añadidas.
-- Ojo: la tabla guarda decisiones de personas («paga por»); solo se borra si nadie ha pulsado todavía (la vuelta atrás falla si hay filas).
select public._restaurar_funcion('public._conta_cobro_comprobar_filas(uuid,text,uuid)', '20261219T1500_qfj6nv_cb3_arreglos_un_clic');
drop function if exists public.conta_cobro_pasar_al_pagador(uuid, uuid, text);
drop function if exists public.conta_cobro_facturar_aqui(uuid, uuid, text, text);
drop function if exists public.conta_cobro_aceptar_pagador(uuid, uuid, text);
drop function if exists public.conta_cobro_usar_correo_gc(uuid, uuid, text);
drop function if exists public.conta_cobro_tipo_cliente(uuid, uuid, text);
drop function if exists public._conta_cobro_cuotas_vivas(uuid, uuid, text);
drop function if exists public._conta_cobro_mes_texto(text);
drop function if exists public._conta_cobro_arreglo_puede(uuid);
do $$ begin
  if exists (select 1 from public.conta_cobro_paga_por) then raise exception 'conta_cobro_paga_por tiene decisiones de personas: no se borra la tabla.'; end if;
end $$;
drop table public.conta_cobro_paga_por;
