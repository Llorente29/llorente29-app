-- Vuelta atrás del ABO2: _conta_390_lineas como estaba (del respaldo, byte a byte). No hay datos que deshacer.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', '20261227T0330_lm4x5w_abo2_390_abono_de_dos_signos');
