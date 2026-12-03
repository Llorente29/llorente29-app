-- supabase/vuelta-atras/20261201T1635_r23x_decisiones_noviembre.down.sql
--
-- Vuelta atrás de la 1635 (R23x · tanda de datos), EXACTA:
--   · las tres líneas y las tres incidencias mandadas (2, 3 y 4 del 54) vuelven del cobro del 13/11 al del 16/11, con la
--     decisión del 16/11 como estaba (de conta_respaldo_r23x);
--   · las decisiones del 13/11, del 11/11 y del 10/11, EXACTAMENTE como estaban (de su «antes»), con sus partes;
--   · la del cobro de 100,00 € del 01/11, como estaba (de conta_respaldo_r23x), con su parte;
--   · fuera las dos filas de Pendientes que abrió la 1635 (solo si siguen abiertas);
--   · fuera conta_respaldo_r23x.
-- Para si algo no está como lo dejó la 1635 (otra línea mandada en estos cobros, una fila de Pendientes ya resuelta). Sin la
-- empresa de QBO, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_tanda constant text := '20261201T1635_r23x_decisiones_noviembre';
  v_54    constant text := 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  v_16    constant text := 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  v_645   constant text := 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  r record; v_antes jsonb; v_acc uuid; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  if to_regclass('public.conta_respaldo_r23x') is null then raise exception 'R23x · 1635 vuelta atrás: falta conta_respaldo_r23x. PARA.'; end if;
  v_acc := (select account_id from public.company where id = v_e);

  -- La guarda. Ninguna línea viva en estos cobros salvo las tres que movió la 1635.
  for r in select d.clave from public.conta_banco_decision d where d.company_id = v_e and d.antes->>'tanda' = v_tanda loop
    if exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_e and (i.origen_clave = r.clave or i.gc_cobro_id like r.clave || '%')
                 and i.estado in ('mandando', 'mandada', 'facturada')
                 and i.id::text not in (select x.clave from public.conta_respaldo_r23x x where x.que = 'incidencia')) then
      raise exception 'R23x · 1635 vuelta atrás: el cobro % ya tiene otra línea mandada: primero «Deshacer» en «Facturar el mes». PARA.', r.clave;
    end if;
  end loop;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave in (v_16, v_645)) then
    raise exception 'R23x · 1635 vuelta atrás: el cobro del 16/11 o el de 100,00 € ya tienen otra decisión: PARA.';
  end if;
  select count(*) into v_n from public.conta_factura_pendiente p join public.conta_respaldo_r23x x on x.que = 'pendiente' and x.clave = p.id::text
   where p.company_id = v_e and p.deshecho_at is null and p.resuelto_at is null;
  if v_n <> (select count(*) from public.conta_respaldo_r23x where que = 'pendiente') then
    raise exception 'R23x · 1635 vuelta atrás: alguna fila de Pendientes que abrió la 1635 ya no está abierta: PARA.';
  end if;

  -- 1 · El cobro del 16/11: su decisión, sus tres líneas y sus tres incidencias, como estaban.
  select x.antes into v_antes from public.conta_respaldo_r23x x where x.que = 'decision' and x.clave = v_16;
  insert into public.conta_banco_decision select (jsonb_populate_record(null::public.conta_banco_decision,
    (v_antes->'decision') || jsonb_build_object('company_id', v_e, 'account_id', v_acc, 'clave', v_16))).*;
  update public.conta_banco_decision_linea set clave = v_16 where company_id = v_e and clave = v_54;
  update public.conta_cegid_incidencia i set origen_clave = x.antes->>'origen_clave', gc_cobro_id = x.antes->>'gc_cobro_id',
         movement_id = nullif(x.antes->>'movement_id', '')::uuid
    from public.conta_respaldo_r23x x where x.que = 'incidencia' and i.id::text = x.clave and i.company_id = v_e and i.origen_clave = v_54;

  -- 2 · Las decisiones con «antes» de la 1635, exactas, con sus partes.
  for r in select d.clave, d.antes from public.conta_banco_decision d where d.company_id = v_e and d.antes->>'tanda' = v_tanda loop
    delete from public.conta_banco_decision where company_id = v_e and clave = r.clave;
    insert into public.conta_banco_decision select (jsonb_populate_record(null::public.conta_banco_decision,
      (r.antes->'decision') || jsonb_build_object('company_id', v_e, 'account_id', v_acc, 'clave', r.clave))).*;
    insert into public.conta_banco_decision_parte select (jsonb_populate_record(null::public.conta_banco_decision_parte,
      p || jsonb_build_object('company_id', v_e, 'account_id', v_acc, 'clave', r.clave))).*
      from jsonb_array_elements(case when jsonb_typeof(r.antes->'partes') = 'array' then r.antes->'partes' else '[]'::jsonb end) p;
  end loop;

  -- 3 · El de 100,00 €: su decisión y su parte, como estaban.
  select x.antes into v_antes from public.conta_respaldo_r23x x where x.que = 'decision' and x.clave = v_645;
  insert into public.conta_banco_decision select (jsonb_populate_record(null::public.conta_banco_decision,
    (v_antes->'decision') || jsonb_build_object('company_id', v_e, 'account_id', v_acc, 'clave', v_645))).*;
  insert into public.conta_banco_decision_parte select (jsonb_populate_record(null::public.conta_banco_decision_parte,
    p || jsonb_build_object('company_id', v_e, 'account_id', v_acc, 'clave', v_645))).*
    from jsonb_array_elements(case when jsonb_typeof(v_antes->'partes') = 'array' then v_antes->'partes' else '[]'::jsonb end) p;

  -- 4 · Fuera las filas de Pendientes que abrió la 1635.
  delete from public.conta_factura_pendiente p using public.conta_respaldo_r23x x
   where x.que = 'pendiente' and p.id::text = x.clave and p.company_id = v_e and p.deshecho_at is null and p.resuelto_at is null;
end $vuelta$;

drop table if exists public.conta_respaldo_r23x;
