-- supabase/migrations/20261229T0200_o8phjc_111_nominas_en_su_casilla.sql
-- cambia: public.conta_impuesto_retenciones_diario(uuid,integer,text) · prueba: supabase/staging/sql/20261229_o8phjc_111_nominas_prueba.sql
-- cambia: public.conta_impuesto_190_calcular(uuid,integer) · prueba: supabase/staging/sql/20261229_o8phjc_111_nominas_prueba.sql
--
-- EL 111 Y EL 190 · la retención de una nómina va con las nóminas, y un asiento que solo la cambia de cuenta no repite el sueldo.
--
--   1 · El diario de retenciones ponía en «profesionales» (casillas [08] y [09] del 111) toda línea de la 4751 que dijera modelo 111, salvo la de un administrador.
--       También la del tipo «trabajo» (Rendimientos del trabajo), que es el que Sumied pone en las nóminas que propone. Pasa a nóminas ([02] y [03]).
--       El total del 111 ([28] y [30]) no cambia. Medido el 28/12: 6 asientos de 3 empresas; los de trimestres presentados no se recalculan.
--   2 · El 190 suma las nóminas con retención y, aparte, las que mueven la 640 sin mover la 4751. Si una nómina lleva su retención en otra cuenta y un segundo
--       asiento la pasa a la 4751 (la 20261229T0210, QBO), el sueldo saldría dos veces: una por la 640 de la nómina y otra por la base de ese asiento.
--       La base de un asiento de tipo «trabajo» sin ningún gasto (grupo 6) no se suma en el año: su sueldo ya entra por la 640. Lo retenido, sí. Los autónomos en
--       estimación no cambian: su 190 sale de los libros, no del diario.
--
-- Mismas firmas: se cambia un trozo de cada una sobre la función que está puesta, y se para si no es la medida.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0200_o8phjc_111_nominas_en_su_casilla.down.sql (la de antes, byte a byte).
set local lock_timeout = '10s';

do $$
declare r record; v_def text; v_veces int;
begin
  for r in select * from (values
    (1, 'public.conta_impuesto_retenciones_diario(uuid,integer,text)',
     $a$when x.modelo_linea = '111' and x.tipo_linea = 'administradores' then '111_nomina'$a$,
     $b$when x.modelo_linea = '111' and x.tipo_linea in ('administradores', 'trabajo') then '111_nomina'  -- o8phjc: la nómina que propone Sumied lleva «trabajo»$b$),
    (2, 'public.conta_impuesto_190_calcular(uuid,integer)',
     $a$  select coalesce(sum((x->>'base')::numeric), 0), coalesce(sum((x->>'retenido')::numeric), 0) into v_nom_base, v_nom_ret
    from jsonb_array_elements(v_asientos) x where x->>'tipo' = '111_nomina';$a$,
     $b$  -- o8phjc: en el diario, un asiento de tipo «trabajo» sin ningún gasto solo pasa la retención a la 4751; su sueldo está en la nómina, que entra abajo por la 640.
  -- Lo de los libros de un autónomo (lleva «documento») no es un asiento: su base cuenta siempre.
  select coalesce(sum((x->>'base')::numeric) filter (where x->>'tipo_retencion' is distinct from 'trabajo' or x ? 'documento'
             or exists (select 1 from public.journal_line l join public.company_account ca on ca.id = l.company_account_id
                         where l.entry_id = (x->>'asiento')::uuid and ca.code ~ '^6')), 0),
         coalesce(sum((x->>'retenido')::numeric), 0) into v_nom_base, v_nom_ret
    from jsonb_array_elements(v_asientos) x where x->>'tipo' = '111_nomina';$b$)
  ) t(n, firma, antes, ahora) order by n loop
    perform public._respaldar_funcion(r.firma, '20261229T0200');
    v_def := pg_get_functiondef(r.firma::regprocedure);
    if position(r.ahora in v_def) > 0 then continue; end if;  -- ya puesta
    v_veces := (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes);
    if v_veces <> 1 then raise exception '%: se esperaba el trozo una vez y está %. Ha cambiado: no se toca.', r.firma, v_veces; end if;
    execute replace(v_def, r.antes, r.ahora);
  end loop;
end $$;
