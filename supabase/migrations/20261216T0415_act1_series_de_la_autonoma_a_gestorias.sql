-- supabase/migrations/20261216T0415_act1_series_de_la_autonoma_a_gestorias.sql
--
-- ACT1 (16/12) · LAS SERIES 1, 2 Y 3 DE LA AUTÓNOMA, A SU ACTIVIDAD DE GESTORÍAS. Decisión de Julio (16/12, 03:58): las series
-- de la autónoma van a la misma actividad que en ERP10. Comprobado en su fichero de ERP10: las series 1, 2 y 3, en 2025 y en
-- 2026, van todas a la actividad 2 de ERP10, que en Sumied es la 799 Gestorías (company_activity de esa empresa con
-- erp10_number = 2, profesional, la principal y de alta).
--
-- Medido en producción, solo lectura, el 16/12 a las 04:15: la empresa tiene tres series (1, 2 y 3, facturas, activas; 58
-- facturas en la 1, 0 en la 2 y 1 en la 3) y una sola actividad con número 2 de ERP10 (epígrafe 2_799, de alta). La columna
-- invoice_series.actividad_id la añade la 2245 de esta misma tanda: hoy ninguna serie tiene actividad.
--
-- Cómo: solo las series de esa empresa con código 1, 2 o 3 (company_id y code, que son únicos juntos) y SOLO si hoy no
-- tienen actividad; una que ya la tenga no se toca y se dice. La actividad se busca por la empresa y su número de ERP10, y
-- tiene que ser una sola, de alta: si no, PARA sin escribir nada. En una base donde no está la empresa (staging, una
-- local), no hace nada y lo dice.
--
-- DESTRUYE (el analizador: «autorizo»): un update sobre invoice_series, que existe. Va con «autorizo» y el nombre de este fichero.
-- Vuelta atrás: supabase/vuelta-atras/20261216T0415_act1_series_de_la_autonoma_a_gestorias.down.sql (las deja sin actividad).

do $$
declare
  v_empresa constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_act uuid;
  v_n integer;
  v_ya integer;
  v_puestas integer;
begin
  if not exists (select 1 from public.company where id = v_empresa) then
    raise notice 'ACT1 · la autónoma no está en esta base: ninguna serie que poner.';
    return;
  end if;
  select count(*) into v_n from public.company_activity where company_id = v_empresa and erp10_number = 2;
  if v_n <> 1 then
    raise exception 'ACT1 · la autónoma tiene % actividades con el número 2 de ERP10 (se esperaba una, la 799 Gestorías): no se pone ninguna serie.', v_n;
  end if;
  select id into v_act from public.company_activity
   where company_id = v_empresa and erp10_number = 2 and iae_code = '2_799' and ended_on is null;
  if v_act is null then
    raise exception 'ACT1 · la actividad 2 de ERP10 de la autónoma ya no es la 799 Gestorías de alta que se midió: no se pone ninguna serie.';
  end if;
  select count(*) into v_ya from public.invoice_series
   where company_id = v_empresa and code in ('1', '2', '3') and actividad_id is not null and actividad_id <> v_act;
  if v_ya > 0 then
    raise notice 'ACT1 · % series de la 1, 2 y 3 ya tienen otra actividad: esas no se tocan.', v_ya;
  end if;
  update public.invoice_series set actividad_id = v_act
   where company_id = v_empresa and code in ('1', '2', '3') and actividad_id is null;
  get diagnostics v_puestas = row_count;
  raise notice 'ACT1 · % series de la autónoma (de la 1, 2 y 3) van ahora a la actividad 2 · Gestorías, como en ERP10.', v_puestas;
end $$;
