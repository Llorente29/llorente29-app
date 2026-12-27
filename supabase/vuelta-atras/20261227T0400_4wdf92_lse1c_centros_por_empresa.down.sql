-- supabase/vuelta-atras/20261227T0400_4wdf92_lse1c_centros_por_empresa.down.sql
-- Vuelta atrás de la LSE1c: cada función vuelve a su texto de antes (el parche al revés), y se quitan políticas, disparadores,
-- funciones nuevas y la columna. SE PIERDE la empresa de cada centro (la columna).
set local lock_timeout = '10s';

-- 1 · Las funciones, como estaban.
do $parches$
declare
  p record; v_def text; v_n int;
begin
  for p in
    select * from (values
      -- Liberar una fase: solo a quien ve, y con varias empresas en una cuenta con marca, por centro.
      ('public.release_phase_for_group(uuid,uuid,text,uuid,text)',
       'if p_location_id is null and p_role is null then',
       E'if p_location_id is null and exists (select 1 from public.accounts a where a.id = p_account_id and a.product_brand is not null)\n     and (select count(*) from public.company c where c.account_id = p_account_id and c.is_active) > 1 then\n    raise exception ''Elige un centro: el puesto solo abarcaría a todas las empresas.'' using errcode = ''22023'';\n  end if;\n  if p_location_id is null and p_role is null then', 1),
      ('public.release_phase_for_group(uuid,uuid,text,uuid,text)',
       'and (p_role is null or e.position = p_role)',
       'and (p_role is null or e.position = p_role) and public._acc_ve_empresa(e.company_id)', 1),
      -- El centro de Cegid que se confirma es de la empresa del lote.
      ('public.lab_confirmar_centro(uuid,text,uuid)',
       'if nullif(btrim(p_centro), '''') is null then',
       E'if exists (select 1 from public.locations l where l.id = p_location_id and l.company_id is not null and l.company_id is distinct from v_lote.company_id) then\n    raise exception ''Ese centro es de otra empresa.'' using errcode = ''22023'';\n  end if;\n  if nullif(btrim(p_centro), '''') is null then', 1),
      ('public.lab_volcar_lote(uuid)',
       'cl.centro = v_centro;',
       E'cl.centro = v_centro\n       and exists (select 1 from public.locations x where x.id = cl.location_id and (x.company_id is null or x.company_id is not distinct from v_lote.company_id));', 1),
      -- El centro que se propone al importar, solo de la empresa del lote (es security definer: no lo tapa la política).
      ('public.lab_centros_del_lote(uuid)',
       'where l.account_id = v_lote.account_id and c.centro <> ''__sin_centro__''',
       'where l.account_id = v_lote.account_id and (l.company_id is null or l.company_id is not distinct from v_lote.company_id) and c.centro <> ''__sin_centro__''', 1),
      -- El 190: las nóminas ya se reparten por empresa; solo se avisa si hay alguna sin empresa ese año.
      ('public.conta_impuesto_190_calcular(uuid,integer)',
       'case when not v_una_empresa then ''La cuenta tiene más de una empresa: sus nóminas no se pueden repartir.'' end',
       'case when not v_una_empresa and exists (select 1 from public.payroll_cost x where x.account_id = c.account_id and x.company_id is null and x.period_year = p_year) then ''La cuenta tiene más de una empresa y hay nóminas sin empresa ese año: no entran en ningún 190.'' end', 1)
    ) as t(firma, viejo, nuevo, veces)
  loop
    v_def := pg_get_functiondef(p.firma::regprocedure);
    v_n := (length(v_def) - length(replace(v_def, p.nuevo, ''))) / length(p.nuevo);
    if v_n <> p.veces then
      raise exception 'LSE1c: % tiene % veces «%» y se esperaban % (no es lo que dejó la migración): no se toca nada.', p.firma, v_n, p.nuevo, p.veces
        using errcode = 'P0001';
    end if;
    execute replace(v_def, p.nuevo, p.viejo);
  end loop;
end $parches$;

-- 2 · Políticas.
alter policy acc_empresa on public.course_assignment
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
drop policy if exists acc_empresa on public.locations;
drop policy if exists acc_empresa on public.open_shifts;
drop policy if exists acc_empresa on public.schedules;
drop policy if exists acc_empresa on public.shift_templates;
drop policy if exists acc_empresa on public.open_shift_requests;

-- 3 · Disparadores, funciones y columna.
drop trigger if exists trg_lse1c_centro on public.employees;
drop trigger if exists trg_lse1c_cambio on public.employees;
drop trigger if exists trg_lse1c_empresa on public.locations;
drop function if exists public.lab_empresa_corregir(uuid, uuid, text);
drop function if exists public._lse1c_cambio_de_empresa();
drop function if exists public._lse1c_centro_del_trabajador();
drop function if exists public._lse1c_centro_empresa();
drop function if exists public._acc_ve_empresa_de_centro(uuid);
drop function if exists public._acc_ve_centro(uuid, uuid);
drop index if exists public.locations_company_idx;
alter table public.locations drop column if exists company_id;
