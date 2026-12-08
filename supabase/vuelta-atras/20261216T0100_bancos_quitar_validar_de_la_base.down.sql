-- supabase/vuelta-atras/20261216T0100_bancos_quitar_validar_de_la_base.down.sql
--
-- Vuelta atrás de la 0100: conta_pendientes, desde su respaldo (la de la 0490: con bancos_validar, y apartando de
-- asientos_por_validar los propuestos del banco). El front no lee bancos_validar desde el #1043: no se rompe nada.
select public._restaurar_funcion('public.conta_pendientes(uuid)', '20261216T0100_bancos_quitar_validar_de_la_base');
comment on function public.conta_pendientes(uuid) is
  'S02 · PR 3 (0490). Solo lee. Lo que espera una acción de una persona en una empresa, contado una vez con la vara de su pantalla: compras_filas (compras_mirar crudo; compras_decidir lo agrupa el cliente con agruparAMirar, por eso va null), facturas_para_mirar y facturas_por_aclarar (conta_documentos_recibidos, 12 meses), asientos_por_validar (propuesto|borrador menos lo que se decide en su sitio y lo que espera), bancos_confirmar, bancos_aclarar y bancos_validar. Null = no se ha podido contar.';
