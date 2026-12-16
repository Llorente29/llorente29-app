-- supabase/vuelta-atras/20261216T0415_act1_series_de_la_autonoma_a_gestorias.down.sql
--
-- ACT1 · La vuelta atrás de la 0415: las series 1, 2 y 3 de la autónoma, otra vez sin actividad (antes de la tanda no tenían:
-- la columna la añade la 2245). Solo las que van a la actividad 2 de ERP10 (799 Gestorías), que es lo que puso la 0415.
update public.invoice_series s set actividad_id = null
 where s.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
   and s.code in ('1', '2', '3')
   and s.actividad_id = (select a.id from public.company_activity a
                          where a.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and a.erp10_number = 2);
