-- supabase/migrations/20261214T2250_fix2_epigrafe_con_punto.sql
--
-- FIX2 (14/12) · EL EPÍGRAFE DE LAS ACTIVIDADES YA IMPORTADAS DE ERP10 CUYO EPÍGRAFE LLEVABA PUNTO. Necesita la 2245 delante (la
-- columna company_activity.erp10_epigrafe). La importación (IMP2/IMP4) guardaba solo la clave del catálogo del I.A.E. en solo
-- cifras (iae_code «1_8495») y la ficha enseñaba «8495»; en ERP10 es «849.5».
--
-- QUÉ TOCA, y solo eso: las actividades traídas de ERP10 (erp10_number no nulo) sin epígrafe de ERP10 todavía, cuyo iae_code
-- es un EPÍGRAFE del catálogo (iae_heading.level = 'epigrafe', hijo de un grupo de tres cifras): ésas son las que en ERP10 se
-- escriben con punto (grupo «849» + «.» + «5»). Las de un GRUPO («722», «799», «834») se escriben sin punto: no se tocan (la
-- ficha las enseña igual; la próxima importación les pone el suyo). Solo escribe la columna nueva: no cambia ni el iae_code, ni
-- la descripción, ni nada de lo de ERP10.
--
-- Medido en producción (solo lectura, 14/12 22:30 Madrid): 4 actividades traídas de ERP10 en todo Sumied, todas de la misma
-- empresa (la autónoma de la cuenta del despacho QBO, dc43e21d…); 1 con epígrafe del catálogo (la n.º 3, iae_code 1_8495, en
-- ERP10 «849.5»), 3 con grupo. La guarda para si toca más de las que había en esa medida (1) o si una no sale con el formato
-- «ddd.d…»: el número de hoy puede cambiar si alguien importa otra autónoma antes del real; entonces se vuelve a medir.
--
-- DESTRUYE O MUEVE (update sobre lo que existe): solo con «autorizo». Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261214T2250_fix2_epigrafe_con_punto.down.sql

do $$
declare n int; malos int;
begin
  with c as (
    update public.company_activity a
       set erp10_epigrafe = substr(split_part(a.iae_code, '_', 2), 1, 3) || '.' || substr(split_part(a.iae_code, '_', 2), 4)
      from public.iae_heading h
     where h.code = a.iae_code and h.level = 'epigrafe'
       and a.erp10_number is not null and a.erp10_epigrafe is null
       and length(split_part(a.iae_code, '_', 2)) >= 4
    returning a.erp10_epigrafe
  )
  select count(*), count(*) filter (where erp10_epigrafe !~ '^[0-9]{3}\.[0-9]+$') into n, malos from c;
  if malos > 0 then raise exception 'FIX2 · 2250: % epígrafes no han salido con el formato ddd.d; no se aplica.', malos; end if;
  if n > 1 then raise exception 'FIX2 · 2250: tocaría % actividades y en la medida del 14/12 era 1; vuelve a medir antes de aplicar.', n; end if;
  raise notice 'FIX2 · 2250: % actividad(es) con su epígrafe de ERP10 con punto.', n;
end $$;
