-- supabase/vuelta-atras/20261214T1348_num1_contadores_autonoma.down.sql
--
-- Vuelta atrás de la 1348 (NUM1 · A): cada contador de la autónoma al valor medido antes (serie 1 = 631, serie 2 = 9, 2026),
-- solo si sigue exactamente en el que dejó la 1348 (632 y 19). Si ya se ha emitido con él, no se baja: bajar un contador por
-- debajo de una emitida es repetir un número.
-- sin prueba con datos: la empresa solo existe en producción (en staging la 1348 no encuentra nada que tocar); las dos
-- sentencias van ancladas al valor exacto que deja la 1348, y el ensayo de producción la pasa sobre los datos de verdad
-- (tanda y vuelta atrás, con la cuenta num1-contadores-erp10.sql igual que antes).
update public.customer_invoice_counter set last_number = 631
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and series_code = '1' and fiscal_year = 2026 and last_number = 632;
update public.customer_invoice_counter set last_number = 9
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and series_code = '2' and fiscal_year = 2026 and last_number = 19;
