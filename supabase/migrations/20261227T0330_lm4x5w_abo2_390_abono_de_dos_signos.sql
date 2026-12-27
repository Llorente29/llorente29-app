-- supabase/migrations/20261227T0330_lm4x5w_abo2_390_abono_de_dos_signos.sql
-- cambia: public._conta_390_lineas · prueba: supabase/staging/sql/20261227_lm4x5w_abo2_390_abono_de_dos_signos_prueba.sql
--
-- ABO2 · UN ABONO CON TRAMOS DE LOS DOS SIGNOS, EN EL 390 COMO EN EL 303 (Julio, 27/12: «Sí, corregir el cálculo»). El 390 va por tramos y ponía en
-- negativo cada uno: un abono de −81,28 y +71,20 € restaba 152,48 € de base, cuando el 303 (que mira la factura entera) resta 10,08 €. Desde esta, el
-- abono se da la vuelta entero: si sus tramos suman en positivo (el traído de ERP10), todos cambian de signo; si ya suman en negativo (el leído del
-- PDF), se dejan. Base y cuota por separado, como el 303; el tramo exento no decide, como en el 303 (ALT8c).
--
-- MEDIDO en producción el 27/12: de 393 abonos con tramos, solo cambian dos, los dos de 2026: uno pasa de −152,48 / −32,02 a −10,08 / −2,12 €; el otro
-- solo en su tramo al 0 %, que no va a ninguna casilla.
--
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido (cada trozo, las veces que se dicen; si no, para) y con respaldo:
-- _conta_390_lineas. DATOS: ninguno. Ningún 390 guardado se recalcula solo. Nada en el camino del pedido.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261227T0330_lm4x5w_abo2_390_abono_de_dos_signos.down.sql

create or replace function pg_temp.abo2_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'ABO2: no está %.', p_firma; end if;
  if strpos(v_def, 'ABO2') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'ABO2: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261227T0330_lm4x5w_abo2_390_abono_de_dos_signos');
  execute v_def;
end $$;

select pg_temp.abo2_cambiar('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['case when z.ab then -abs(tt.base) else tt.base end', 'z.sb * tt.base', '1'],
  array['case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end', 'z.sc * tt.vat_amount', '5'],
  array['cross join lateral (select coalesce((select s.doc_kind = ''credit_note'' from public.supplier_invoice s where s.id = (f.v).source_id), false) as ab) z',
        '-- ABO2 · un abono resta entero, con sus tramos de los dos signos, como en el 303: se da la vuelta a todos o a ninguno.' || chr(10) ||
        '          cross join lateral (select case when ab.es and ab.base > 0 then -1 else 1 end as sb, case when ab.es and ab.cuota > 0 then -1 else 1 end as sc' || chr(10) ||
        '                                from (select coalesce((select s.doc_kind = ''credit_note'' from public.supplier_invoice s where s.id = (f.v).source_id), false) as es,' || chr(10) ||
        '                                             coalesce(sum(ta.base) filter (where not (coalesce(ta.vat_pct, 0) = 0 and coalesce(ta.vat_amount, 0) = 0 and coalesce(ta.surcharge_amount, 0) = 0)), sum(ta.base)) as base,' || chr(10) ||
        '                                             sum(ta.vat_amount) as cuota' || chr(10) ||
        '                                        from public.supplier_invoice_tax ta where ta.supplier_invoice_id = (f.v).source_id) ab) z', '1']
]);
