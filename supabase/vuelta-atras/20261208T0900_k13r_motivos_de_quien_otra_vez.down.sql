-- K13r · vuelta atrás de 20261208T0900: conta_motivos_para_validar desde su respaldo (vuelve a llamar a la interna
-- _conta_de_quien, como la dejó la X14d). No toca ninguna fila.
select public._restaurar_funcion('public.conta_motivos_para_validar(uuid)', '20261208T0900_k13r_motivos_de_quien_otra_vez');
