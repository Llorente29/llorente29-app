-- supabase/migrations/20261219T1900_bhjtkx_cb6_bubbledetail_a_la_sociedad.sql
--
-- CB6 · tanda de datos 1 de 4 del cobro de Anny (Julio, «OK» 19/12/2026 18:07; plan CB1–CB5 aprobado 19/12 12:15, «BubbleDetail a la sociedad»).
-- Las 15 cuotas vivas de enero de 2027 que están en la ficha de su administrador (persona) pasan a la ficha de BubbleDetail SL,
-- que es quien las paga por GoCardless. Lo hace la función ya fusionada y revisada (CB3), no una escritura nueva:
-- conta_cobro_pasar_al_pagador, que NO pasa nada si un precio cambiaría ni si una de las dos fichas tiene ya una nota con número.
-- Y guarda «paga por» (tipo «pasadas»). No crea ni cambia ningún objeto. Nada va a clientes.
--
-- (Solo se fija si el periodo de la tarifa es el de la cuota —mes con mes, anio con anio—: si no, no se fija y la tanda para; medido: coinciden las 10.)
-- ANTES DE PASAR, EL PRECIO SE FIJA. Medido 19/12 en producción: 10 de las 15 cuotas no tienen precio propio y cobran lo que dice la tarifa de la
-- ficha del administrador (8 de 10,00 €, 1 mensual de 100,00 € y 1 anual de 100,00 €). Al pasarlas a la sociedad, que no tiene esa tarifa, el precio cambiaría y la
-- función se niega (con razón). Así que cada una de esas 10 recibe como precio propio EXACTAMENTE lo que la tarifa le da hoy: el mes de enero
-- queda igual (280,00 €) y, si la tarifa cambia algún día, esas cuotas ya no la siguen: lo que se ve es lo que se cobra.
--
-- cambia: public.conta_linea · prueba: supabase/staging/sql/20261219_cb6_datos_cobro_prueba.sql
--
-- LA GUARDA: tienen que ser exactamente estas 15 cuotas de la ficha f15f44e5 (todas pagadas por el cliente de GoCardless CU001NMAFSPWN6,
-- atado a la ficha 61a5152c), o no se cambia nada.
do $$
declare
  v_emp   constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';  -- Anny
  v_admin constant uuid := 'f15f44e5-264b-40af-8403-eda8e178dd62';  -- ficha del administrador (persona)
  v_soc   constant uuid := '61a5152c-224c-41e5-931e-b6583a734dcf';  -- ficha de la sociedad
  v_n int; v_total numeric; v_r jsonb; v_despues int; v_resto int; v_pinned int;
begin
  if not exists (select 1 from public.company where id = v_emp) then raise notice 'CB6: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);   -- la puerta del servidor, solo dentro de esta transacción
  select count(*), count(*) filter (where gc_cliente_id = 'CU001NMAFSPWN6' and enlace = 'atado' and en_party = v_soc and gc_party = v_soc)
    into v_n, v_despues from public._conta_cobro_cuotas_vivas(v_emp, v_admin, '2027-01');
  if v_n <> 15 or v_despues <> 15 then
    raise exception 'CB6/1: tienen que ser 15 cuotas de la ficha del administrador, todas pagadas por la sociedad (hay % y % pagadas por ella). No se cambia nada.', v_n, v_despues;
  end if;
  select sum(public.conta_linea_al_mes(linea, date '2027-01-01')) into v_total from public._conta_cobro_cuotas_vivas(v_emp, v_admin, '2027-01');
  if v_total is distinct from 280::numeric then
    raise exception 'CB6/1: el mes de esas 15 cuotas tiene que sumar 280,00 (suma %). No se cambia nada.', v_total;
  end if;

  -- 10 cuotas sin precio propio: se fija el de su tarifa de hoy (solo las de la ficha del administrador, solo las vivas de enero, solo si la tarifa es de importe fijo).
  with t as (
    select c.linea, (select x.importe from public.conta_tarifa x join public.conta_linea l on l.id = c.linea
                      where x.company_id = v_emp and x.servicio_id = l.servicio_id and x.party_id = v_admin
                        and x.desde <= date '2027-01-01' and (x.hasta is null or x.hasta >= date '2027-01-01') and x.periodo in ('mes', 'anio') and x.periodo = l.periodo
                      order by x.desde desc limit 1) as precio
      from public._conta_cobro_cuotas_vivas(v_emp, v_admin, '2027-01') c
      join public.conta_linea l on l.id = c.linea and l.importe_propio is null
  ), u as (
    update public.conta_linea l set importe_propio = t.precio, updated_at = now(), updated_by_name = 'Sumied · CB6 (OK de Julio 19/12)'
      from t where l.id = t.linea and t.precio is not null and l.party_id = v_admin and l.importe_propio is null
    returning l.id)
  select count(*) into v_pinned from u;
  if v_pinned <> 10 then raise exception 'CB6/1: tenían que fijarse 10 precios y se han fijado %. No se cambia nada.', v_pinned; end if;
  if (select sum(public.conta_linea_al_mes(linea, date '2027-01-01')) from public._conta_cobro_cuotas_vivas(v_emp, v_admin, '2027-01')) is distinct from 280::numeric then
    raise exception 'CB6/1: al fijar los precios el mes ya no suma 280,00. No se cambia nada.';
  end if;

  v_r := public.conta_cobro_pasar_al_pagador(v_emp, v_admin, '2027-01');

  select count(*) into v_despues from public._conta_cobro_cuotas_vivas(v_emp, v_soc, '2027-01');
  select count(*) into v_resto from public._conta_cobro_cuotas_vivas(v_emp, v_admin, '2027-01');
  if v_despues < 15 or v_resto <> 0 then raise exception 'CB6/1: tras pasar, la sociedad tiene % cuotas y el administrador %.', v_despues, v_resto; end if;
  if (select sum(public.conta_linea_al_mes(linea, date '2027-01-01')) from public._conta_cobro_cuotas_vivas(v_emp, v_soc, '2027-01')) is distinct from 280::numeric then
    raise exception 'CB6/1: el mes de la sociedad no suma 280,00 tras pasar.';
  end if;
  raise notice 'CB6/1: %', v_r->>'frase';
end $$;
