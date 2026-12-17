-- Vuelta atrás del IVA1b: conta_impuesto_303_apuntes como la dejó la 0700 (sin las autoliquidadas), del respaldo byte a byte.
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261217T0800_dndxdp_iva1b_autoliquidadas');
