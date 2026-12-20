-- supabase/migrations/20261220T1045_owxc9q_alt8c_303_tramo_exento.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261220_owxc9q_alt8c_303_tramo_exento_prueba.sql
--
-- ALT8c · EL 303 DE UN AUTÓNOMO, COMO ERP10, CON TRAMOS EXENTOS (REGLA 1). El 303 del 1T 2026 del 22 en ERP10 (captura de Julio, 20/12)
-- lleva 2.078,14 en la [28]; Sumied, 2.088,49. La diferencia, 10,35, son dos tramos al 0 % y sin cuota (1,80 y 8,55) de dos
-- recibidas que sí llevan I.V.A. en sus otros tramos: Sumied sumaba en la [28] la base entera de la factura; ERP10 deja fuera la base
-- de un tramo exento (no hay cuota que deducir). Ahora, si una recibida de autónomo tiene algún tramo al 0 % sin cuota ni recargo, su
-- base en el 303 es la suma de sus otros tramos (con su signo; así también las traídas antes del ALT8 con el descuento en positivo,
-- cuya cabecera sí lo resta); sin tramos así, o autoliquidada, la de la factura, como siempre. Casilla, signo de un abono, cuota y
-- deducible, igual. (Revisión Opus 20/12: M1 autoliquidadas aparte; M2 cabecera que no suma sus tramos.)
-- Medido el 20/12 (desde 2025-07): 22 (1T y 3T 2026), 78 (1T y 2T 2026) y otra empresa (3T 2025) tienen tramos así.
--
-- Cambia en caliente una función (misma firma, por sustitución de texto medido, con respaldo). Sin tablas ni filas. Nada en el camino
-- del pedido. Se puede pasar dos veces (si ya lleva «ALT8c», no se toca).
-- Vuelta atrás: supabase/vuelta-atras/20261220T1045_owxc9q_alt8c_303_tramo_exento.down.sql

create or replace function pg_temp.alt8c_cambiar(p_firma text, p_cambios text[][])
returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'ALT8c') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'ALT8c: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261220T1045_owxc9q_alt8c_303_tramo_exento');
  execute v_def;
end $$;

select pg_temp.alt8c_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  -- a · la base sin sus tramos exentos (0 %, sin cuota ni recargo)
  array['    cross join lateral (select si.doc_kind = ''credit_note'' as abono) s',
        '    cross join lateral (select si.doc_kind = ''credit_note'' as abono) s' || chr(10) ||
        '    -- ALT8c · Un tramo al 0 % y sin cuota (exento) no suma su base en el 303, como ERP10 (303 1T 2026 del 22: [28] 2.078,14): con' || chr(10) ||
        '    -- alguno así, la base es la suma de sus otros tramos (con su signo); sin ninguno, la de la factura, como siempre.' || chr(10) ||
        '    cross join lateral (select case when exists (select 1 from public.supplier_invoice_tax t where t.supplier_invoice_id = si.id and t.account_id = si.account_id' || chr(10) ||
        '                                                   and coalesce(t.vat_pct, 0) = 0 and coalesce(t.vat_amount, 0) = 0 and coalesce(t.surcharge_amount, 0) = 0 and t.base <> 0)' || chr(10) ||
        '                                     then coalesce((select sum(t.base) from public.supplier_invoice_tax t where t.supplier_invoice_id = si.id and t.account_id = si.account_id' || chr(10) ||
        '                                                     and not (coalesce(t.vat_pct, 0) = 0 and coalesce(t.vat_amount, 0) = 0 and coalesce(t.surcharge_amount, 0) = 0)), 0)' || chr(10) ||
        '                                     else coalesce(si.tax_base_total, 0) end as base) bx', '1'],
  -- b · y esa es la base del apunte
  array['''tax_base'', case when s.abono then -abs(coalesce(si.tax_base_total, 0)) else coalesce(si.tax_base_total, 0) end,',
        -- (una autoliquidada, como siempre: se decide y se declara por la base de la factura)
        '''tax_base'', case when s.abono then -abs(case when al.autoliquidada then coalesce(si.tax_base_total, 0) else bx.base end) else case when al.autoliquidada then coalesce(si.tax_base_total, 0) else bx.base end end,', '1']
]);
