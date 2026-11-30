-- supabase/migrations/20261130T0515_x14o_linea_sin_cuenta.sql
-- cambia: public.conta_traer_cargar · prueba: supabase/staging/sql/20261130_x14o_linea_sin_cuenta_prueba.sql
-- cambia: public._conta_traer_seguir · prueba: supabase/staging/sql/20261130_x14o_linea_sin_cuenta_prueba.sql
--
-- X14o (30/11): con el X14n en producción, «Volver a intentarlo» del 2026 de QBO Integrity paró otra vez en
-- conta_traer_cargar, cinco veces entre las 04:07:59 y las 04:09:16 UTC: «El diario usa la cuenta , que no está en el plan
-- de cuentas de los ficheros ni se puede crear». La cuenta va vacía: ERP10 da líneas SIN subcuenta. No es el 2662 (que viene
-- sin ninguna línea): según «Verlos», mayo y julio traen 2 líneas más cada uno que el resumen de ERP10, y ningún asiento
-- repetido.
--
-- La regla (Julio): foto fiel de ERP10, sin tocar ERP10, y nunca se inventa una cuenta.
--   1. conta_traer_cargar:
--      · una línea SIN cuenta y CON importe para, y dice cuál: el asiento, su fecha, el número de la línea y el importe;
--      · una línea sin cuenta a 0 en el debe y en el haber no lleva nada: no cuenta como «cuenta que falta»;
--      · una cuenta vacía de lo leído no se intenta crear (decía «La cuenta  no tiene 8 dígitos»).
--   2. _conta_traer_seguir: la línea sin cuenta y a 0 no entra (no hay cuenta a la que apuntarla, y no se inventa), y queda
--      dicha en lo que hay que mirar, con su asiento y su fecha. Se cuentan en la carga (lineas_sin_cuenta).
-- Las dos funciones, cambiadas en su sitio (los trozos medidos, una vez cada uno, como el X14n), con respaldo antes.
-- No cambia ninguna fila. Vuelta atrás: supabase/vuelta-atras/20261130T0515_x14o_linea_sin_cuenta.down.sql.

select public._respaldar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261130T0515_x14o_linea_sin_cuenta');
select public._respaldar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261130T0515_x14o_linea_sin_cuenta');

do $do$
declare
  v_def text; v_viejo text[]; v_nuevo text[]; i int; v_n int; v_que text;
begin
  for v_que in select unnest(array['public.conta_traer_cargar(uuid,text,jsonb,text)', 'public._conta_traer_seguir(uuid,timestamp with time zone)']) loop
    v_def := pg_get_functiondef(v_que::regprocedure);
    continue when strpos(v_def, 'X14o') > 0;   -- ya pasada
    if v_que like 'public.conta_traer_cargar%' then
      v_viejo := array[
$v$    v_tot_debe := v_tot_debe + v_debe; v_tot_haber := v_tot_haber + v_haber; v_apuntes := v_apuntes + coalesce((a->>'apuntesLeidos')::int, v_n);$v$,
$v$    v_code := trim(x->>'codigo'); v_nombre := nullif(trim(x->>'nombre'), '');$v$,
$v$   where not exists (select 1 from public.company_account c where c.company_id = p_company and c.code = y->>'cuenta');$v$];
      v_nuevo := array[
$n$    -- X14o · Una línea sin cuenta y con importe no se puede traer (no se inventa la cuenta): para, y dice cuál.
    declare v_x14o record;
    begin
      select y.o, coalesce(nullif(y.v->>'debe', '')::numeric, 0) debe, coalesce(nullif(y.v->>'haber', '')::numeric, 0) haber into v_x14o
        from jsonb_array_elements(a->'apuntes') with ordinality y(v, o)
       where nullif(trim(coalesce(y.v->>'cuenta', '')), '') is null
         and (coalesce(nullif(y.v->>'debe', '')::numeric, 0) <> 0 or coalesce(nullif(y.v->>'haber', '')::numeric, 0) <> 0)
       order by y.o limit 1;
      if v_x14o.o is not null then
        raise exception 'El asiento % del % trae de % una línea sin cuenta (la %.ª, con % al debe y % al haber): sin su cuenta no se puede traer, y Sumied no se la inventa. No se ha traído nada.',
          coalesce(nullif(a->>'documento', ''), a->>'clave'), to_char((a->>'fecha')::date, 'DD/MM/YYYY'), v_nombre_prog, v_x14o.o,
          public._conta_traer_euros(v_x14o.debe), public._conta_traer_euros(v_x14o.haber) using errcode = '23514', hint = 'sin_cuenta';
      end if;
    end;
    v_tot_debe := v_tot_debe + v_debe; v_tot_haber := v_tot_haber + v_haber; v_apuntes := v_apuntes + coalesce((a->>'apuntesLeidos')::int, v_n);$n$,
$n$    v_code := trim(x->>'codigo'); v_nombre := nullif(trim(x->>'nombre'), '');
    continue when coalesce(v_code, '') = '';   -- X14o · una cuenta vacía de lo leído no es una cuenta: no se crea$n$,
$n$   where nullif(trim(coalesce(y->>'cuenta', '')), '') is not null   -- X14o · la línea sin cuenta (a 0: lo de arriba ya ha parado las otras) no entra
     and not exists (select 1 from public.company_account c where c.company_id = p_company and c.code = y->>'cuenta');$n$];
    else
      v_viejo := array[$v$        -- X14n · Una línea a 0 en el debe y en el haber entra tal cual, como en ERP10 (foto fiel), marcada external_zero.$v$,
                       $v$'lineas_a_cero', coalesce((st->>'lineas_a_cero')::int, 0));$v$];
      v_nuevo := array[$n$        -- X14o · Una línea sin cuenta (a 0: conta_traer_cargar ya ha parado las que llevan importe) no lleva nada y no
        -- hay cuenta a la que apuntarla: no entra, y se dice. Nunca se inventa una cuenta.
        if nullif(trim(coalesce(l->>'cuenta', '')), '') is null then
          v_mirar := v_mirar || jsonb_build_object('que', 'sin_cuenta', 'frase',
            format('El asiento %s del %s trae de %s una línea sin cuenta y a 0 en el debe y en el haber: no lleva nada y no entra.',
                   coalesce(nullif(a->>'documento', ''), a->>'clave'), to_char((a->>'fecha')::date, 'DD/MM/YYYY'), v_nombre_prog));
          st := jsonb_set(st, '{lineas_sin_cuenta}', to_jsonb(coalesce((st->>'lineas_sin_cuenta')::int, 0) + 1));
          continue;
        end if;
        -- X14n · Una línea a 0 en el debe y en el haber entra tal cual, como en ERP10 (foto fiel), marcada external_zero.$n$,
                       $n$'lineas_a_cero', coalesce((st->>'lineas_a_cero')::int, 0), 'lineas_sin_cuenta', coalesce((st->>'lineas_sin_cuenta')::int, 0));   -- X14o$n$];
    end if;
    for i in 1 .. array_length(v_viejo, 1) loop
      v_n := (length(v_def) - length(replace(v_def, v_viejo[i], ''))) / length(v_viejo[i]);
      if v_n <> 1 then
        raise exception 'X14o: % no es la medida (el trozo % está % veces, no una): no se toca.', v_que, i, v_n;
      end if;
      v_def := replace(v_def, v_viejo[i], v_nuevo[i]);
    end loop;
    execute v_def;
  end loop;
end $do$;
