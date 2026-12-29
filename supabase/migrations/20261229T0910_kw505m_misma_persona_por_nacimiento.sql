-- LABORAL · LAB3f · Con el mismo NIF y el mismo nacimiento es la misma persona, aunque en Cegid su nombre esté escrito de dos maneras.
-- cambia: _lab_misma_persona · prueba: supabase/staging/sql/20261229_kw505m_misma_persona_prueba.sql
--
--   · Sigue a la 20261229T0800. En la primera lectura quedó sin entrar una persona con dos fichas en Cegid: mismo NIF, mismo nacimiento y mismos apellidos,
--     pero otro nombre de pila y sin afiliación. Un NIF mal puesto en la ficha de otro sigue sin mezclar a nadie: no coincide el nacimiento. Y con dos
--     afiliaciones distintas tampoco basta: queda por revisar.
--   · No toca ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0910_kw505m_misma_persona_por_nacimiento.down.sql
set local lock_timeout = '10s';
select public._respaldar_funcion('public._lab_misma_persona(uuid,jsonb)', '20261229T0910');
do $$
declare v_def text := pg_get_functiondef('public._lab_misma_persona(uuid,jsonb)'::regprocedure);
  v_antes constant text := $x$when x.nif_hay = x.nif_viene then x.mismo_nombre$x$;
  v_ahora constant text := $x$when x.nif_hay = x.nif_viene then x.mismo_nombre or (coalesce(x.nac_hay = x.nac_viene, false) and (x.naf_hay = '' or x.naf_viene = ''))$x$;
begin
  if position(v_ahora in v_def) > 0 then return; end if;  -- ya puesta
  if (length(v_def) - length(replace(v_def, v_antes, ''))) / length(v_antes) <> 1 then raise exception '_lab_misma_persona ha cambiado: no se toca.'; end if;
  execute replace(v_def, v_antes, v_ahora);
end $$;
