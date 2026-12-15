-- supabase/vuelta-atras/20261214T2250_fix2_epigrafe_con_punto.down.sql
--
-- FIX2 · Vuelta atrás de la 2250: vacía el epígrafe de ERP10 que puso la 2250 (las traídas de ERP10 con epígrafe del catálogo
-- y el epígrafe en el formato que ella escribe). La ficha vuelve a enseñar el del catálogo. Nada más cambia.
update public.company_activity a set erp10_epigrafe = null
  from public.iae_heading h
 where h.code = a.iae_code and h.level = 'epigrafe' and a.erp10_number is not null
   and a.erp10_epigrafe = substr(split_part(a.iae_code, '_', 2), 1, 3) || '.' || substr(split_part(a.iae_code, '_', 2), 4);
