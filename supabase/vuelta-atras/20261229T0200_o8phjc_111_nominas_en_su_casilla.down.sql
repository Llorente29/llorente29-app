-- Vuelta atrás de 20261229T0200 (o8phjc): las dos funciones como estaban, byte a byte, del respaldo que guardó la migración.
-- OJO: con el asiento de la 20261229T0210 puesto, el 190 de QBO repetiría el sueldo de octubre a diciembre.
set local lock_timeout = '10s';
select public._restaurar_funcion(f, '20261229T0200') from unnest(array['public.conta_impuesto_retenciones_diario(uuid,integer,text)', 'public.conta_impuesto_190_calcular(uuid,integer)']) f;
