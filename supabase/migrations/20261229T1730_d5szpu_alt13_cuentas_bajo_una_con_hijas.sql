-- supabase/migrations/20261229T1730_d5szpu_alt13_cuentas_bajo_una_con_hijas.sql
-- cambia: conta_alta_sociedad_comprobar, conta_traer_cargar, _conta_traer_lo_nuevo · prueba: supabase/staging/sql/20261229_d5szpu_alt13_cuentas_bajo_una_con_hijas_prueba.sql
--
-- ALT13 · UNA SUBCUENTA DE ERP10 QUE CUELGA DE UNA CUENTA CON HIJAS (28100000 BAJO LA 281, 43011111 BAJO LA 430) ENTRA TAMBIÉN EN EL ALTA DE UNA SOCIEDAD Y EN LO NUEVO DE CADA DÍA.
--   · Es la misma regla de la 20261221T1500 («Importar empresa», Julio 21/12: Sumied es espejo de ERP10, sin asientos fuera): si ninguna hoja del plan oficial es su madre, cuelga de la cuenta
--     más larga de 3 dígitos o más, como propia y traída, con el nombre de ERP10. El disparador company_account_madre ya lo admite y sigue mirando lo demás.
--   · Una con hoja, igual que antes. Sin hoja ni cuenta de 3 dígitos, se para igual que antes. El plan (pymes o normal) se elige como antes: una cuenta que solo tiene hoja en el normal lo pide.
--   · Dos sociedades con actividad en 2026 no entran por esto.
--   · Las tres funciones llevan su respaldo y solo cambian en su trozo. Esta migración no toca ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261229T1730_d5szpu_alt13_cuentas_bajo_una_con_hijas.down.sql
set local lock_timeout = '10s';

do $$
declare r record; v_def text;
begin
  for r in select f.firma, t.antes, t.despues from (values
    ('comprobar',
     $a$      exists (select 1 from public.pgc_account a where a.plan = 'pymes' and a.is_leaf and a.valid_to is null and u.cuenta like a.code || '%') en_pymes,
      exists (select 1 from public.pgc_account a where a.plan = 'general' and a.is_leaf and a.valid_to is null and u.cuenta like a.code || '%') en_general from usada u)$a$,
     $b$      -- ALT13 · Sin hoja en ninguno de los dos planes, vale la cuenta con hijas de 3 dígitos o más.
      exists (select 1 from public.pgc_account a where a.plan = 'pymes' and a.is_leaf and a.valid_to is null and u.cuenta like a.code || '%')
        or (exists (select 1 from public.pgc_account a where a.plan = 'pymes' and length(a.code) >= 3 and a.valid_to is null and u.cuenta like a.code || '%')
            and not exists (select 1 from public.pgc_account a where a.plan = 'general' and a.is_leaf and a.valid_to is null and u.cuenta like a.code || '%')) en_pymes,
      exists (select 1 from public.pgc_account a where a.plan = 'general' and (a.is_leaf or length(a.code) >= 3) and a.valid_to is null and u.cuenta like a.code || '%') en_general from usada u)$b$),
    ('cuentas',
     $a$     where p.plan = v_plan and p.is_leaf and p.valid_to is null and v_code like p.code || '%' order by length(p.code) desc limit 1;$a$,
     $b$     where p.plan = v_plan and (p.is_leaf or length(p.code) >= 3) and p.valid_to is null and v_code like p.code || '%' order by p.is_leaf desc, length(p.code) desc limit 1;   -- ALT13$b$),
    ('cuentas',
     $a$    if v_code = rpad(v_hoja, v_d, '0') then$a$,
     $b$    if v_code = rpad(v_hoja, v_d, '0') and exists (select 1 from public.pgc_account p where p.plan = v_plan and p.code = v_hoja and p.is_leaf and p.valid_to is null) then   -- ALT13$b$)) t(que, antes, despues)
    join (values ('comprobar', 'public.conta_alta_sociedad_comprobar(uuid,uuid)'), ('cuentas', 'public.conta_traer_cargar(uuid,text,jsonb,text)'),
                 ('cuentas', 'public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)')) f(que, firma) using (que)
  loop
    perform public._respaldar_funcion(r.firma, '20261229T1730');
    v_def := pg_get_functiondef(r.firma::regprocedure);
    continue when position(r.despues in v_def) > 0;   -- ya puesta
    if (length(v_def) - length(replace(v_def, r.antes, ''))) <> length(r.antes) then raise exception 'ALT13: % no es como se midió.', r.firma; end if;
    execute replace(v_def, r.antes, r.despues);
  end loop;
end $$;
