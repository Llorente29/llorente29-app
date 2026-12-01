-- supabase/vuelta-atras/20261201T1635_r23x_decisiones_noviembre.down.sql
--
-- Vuelta atrás de la 1635 (R23x · tanda de datos): las dos decisiones EXACTAMENTE como estaban (de su «antes»), con sus partes;
-- fuera las que puso la 1635 (con sus líneas y partes, en cascada). Solo si siguen como las dejó: si un cobro ya está mandado
-- (tiene su línea), PARA diciendo qué. Sin la empresa de QBO, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_tanda constant text := '20261201T1635_r23x_decisiones_noviembre';
  r record; v_acc uuid;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  v_acc := (select account_id from public.company where id = v_e);
  for r in select d.clave, d.antes from public.conta_banco_decision d where d.company_id = v_e and d.antes->>'tanda' = v_tanda loop
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23x · 1635 vuelta atrás: el cobro % ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.', r.clave;
    end if;
  end loop;
  for r in select d.clave, d.antes from public.conta_banco_decision d where d.company_id = v_e and d.antes->>'tanda' = v_tanda loop
    delete from public.conta_banco_decision where company_id = v_e and clave = r.clave;
    insert into public.conta_banco_decision select (jsonb_populate_record(null::public.conta_banco_decision,
      (r.antes->'decision') || jsonb_build_object('company_id', v_e, 'account_id', v_acc, 'clave', r.clave))).*;
    insert into public.conta_banco_decision_parte select (jsonb_populate_record(null::public.conta_banco_decision_parte,
      p || jsonb_build_object('company_id', v_e, 'account_id', v_acc, 'clave', r.clave))).*
      from jsonb_array_elements(case when jsonb_typeof(r.antes->'partes') = 'array' then r.antes->'partes' else '[]'::jsonb end) p;
  end loop;
end $vuelta$;
