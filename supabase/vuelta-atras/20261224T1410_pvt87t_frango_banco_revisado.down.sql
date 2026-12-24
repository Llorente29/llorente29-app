-- supabase/vuelta-atras/20261224T1410_pvt87t_frango_banco_revisado.down.sql
-- Vuelta atrás: fuera la revisión de los dos bancos de Frango. Solo las filas que puso esa migración.
-- sin prueba con datos: en staging no está esa empresa; probada en local con los 1.752 movimientos (deja 0 revisiones).
delete from public.conta_justificante_revision
 where company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and quien = 'Revisión de los dos bancos, 24/12/2026';
