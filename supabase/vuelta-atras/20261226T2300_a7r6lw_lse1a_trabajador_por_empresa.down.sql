-- supabase/vuelta-atras/20261226T2300_a7r6lw_lse1a_trabajador_por_empresa.down.sql
-- Vuelta atrás de la LSE1a: cada función vuelve a su texto de antes (el parche al revés, con la misma comprobación: si no tiene EXACTAMENTE
-- el texto que puso la migración, PARA sin tocar nada), las políticas vuelven a las de antes, y se quitan los disparadores, las funciones
-- nuevas y las columnas. SE PIERDE la empresa de cada trabajador (la columna): el relleno se puede repetir al volver a aplicar.
set local lock_timeout = '20s';

-- 1 · Las funciones, como estaban.
do $parches$
declare
  p record; v_def text; v_n int;
begin
  for p in
    select * from (values
      -- (firma, texto de antes, texto que puso la migración, veces): se busca el segundo y se devuelve el primero
      ('public.empleados_datos_privados(uuid)',
       E'     and public.current_user_ve_laboral(p_account_id)',
       E'     and public.current_user_ve_laboral(p_account_id)\n     and public._acc_ve_empresa(e.company_id)', 1),
      ('public.lab_poner_iban(uuid,text)',
       'if e.id is null or not public.current_user_ve_laboral(e.account_id) then',
       'if e.id is null or not public.current_user_ve_laboral(e.account_id) or not public._acc_ve_empresa(e.company_id) then', 1),
      ('public.lab_poner_categoria(uuid,text,text)',
       'if k.id is null or not public.current_user_ve_laboral(k.account_id) then',
       'if k.id is null or not public.current_user_ve_laboral(k.account_id) or not public._acc_ve_empresa(k.company_id) then', 1),
      ('public.export_gestoria_mensual(uuid,date,date)',
       'where e.account_id = p_account and e.active',
       'where e.account_id = p_account and e.active and public._acc_ve_empresa(e.company_id)', 1),
      ('public.close_month_balance(uuid,text,date,date)',
       'where e.account_id = p_account and e.active = true',
       'where e.account_id = p_account and e.active = true and public._acc_ve_empresa(e.company_id)', 1),
      ('public.firma_registro_mes_pedir(uuid,boolean)',
       'from public.employees where account_id = p_account_id and active;',
       'from public.employees where account_id = p_account_id and active and public._acc_ve_empresa(company_id);', 1),
      ('public.location_labor_cost(uuid,timestamp with time zone,timestamp with time zone)',
       'AND e.salary IS NOT NULL;',
       'AND e.salary IS NOT NULL AND public._acc_ve_empresa(e.company_id);', 1),
      ('public.companeros_de_trabajo(uuid[])',
       'where e.account_id = any (public.current_user_account_ids())',
       'where e.account_id = any (public.current_user_account_ids()) and public._acc_ve_empresa(e.company_id)', 1),
      -- Las nóminas del mes de UNA empresa: las suyas, y las sin empresa solo si la cuenta tiene una sola.
      ('public.fuente_nominas_mes_v1(uuid,date)',
       'where p.account_id = v_cuenta',
       'where p.account_id = v_cuenta and (p.company_id = p_empresa or p.company_id is null)', 1),
      ('public.conta_cierre_bloque_laboral(uuid,date)',
       'where c.account_id = v_acc and c.period_year = extract(year from v_ini)',
       'where c.account_id = v_acc and (c.company_id = p_company or (c.company_id is null and public._lab_empresa_unica(v_acc) is not null)) and c.period_year = extract(year from v_ini)', 1),
      -- 190: las nóminas de la empresa, y ya no solo cuando la cuenta tiene una (con varias darían a una las de otra).
      ('public.conta_impuesto_190_calcular(uuid,integer)',
       'where pc.account_id = c.account_id and pc.period_year = p_year',
       'where pc.account_id = c.account_id and (pc.company_id = p_company or (pc.company_id is null and v_una_empresa)) and pc.period_year = p_year', 1),
      ('public.conta_impuesto_190_calcular(uuid,integer)',
       'if v_una_empresa then',
       'if true then', 1),
      -- Volcar el historial de Cegid: la empresa del lote manda; con varias empresas y sin empresa en el lote, no se vuelca.
      ('public.lab_volcar_lote(uuid)',
       E'  v_acc := v_lote.account_id;',
       E'  v_acc := v_lote.account_id;\n  if not public._acc_ve_empresa(v_lote.company_id) then\n    raise exception ''NO_AUTORIZADO'' using errcode = ''42501'', hint = ''Ese lote es de una empresa que no llevas.'';\n  end if;\n  if v_lote.company_id is null and (select count(*) from public.company c where c.account_id = v_acc and c.is_active) > 1 then\n    raise exception ''LOTE_SIN_EMPRESA'' using errcode = ''22023'', hint = ''Esta cuenta tiene varias empresas: el lote tiene que ser de una.'';\n  end if;\n  perform set_config(''lse1a.empresa'', coalesce(v_lote.company_id::text, ''''), true);', 1),
      ('public.lab_volcar_lote(uuid)',
       'where e.account_id = v_acc and v_nif is not null and public._lab_nif(e.dni) = v_nif',
       'where e.account_id = v_acc and v_nif is not null and public._lab_nif(e.dni) = v_nif and e.company_id is not distinct from v_lote.company_id', 1),
      -- El centro de Cegid se busca dentro de la empresa del lote (dos clientes pueden tener un «Madrid»).
      ('public.lab_volcar_lote(uuid)',
       'where cl.account_id = v_acc and cl.centro = v_centro;',
       'where cl.account_id = v_acc and cl.company_id is not distinct from v_lote.company_id and cl.centro = v_centro;', 1),
      ('public.lab_centros_del_lote(uuid)',
       'where cl.account_id = v_lote.account_id and cl.centro = c.centro',
       'where cl.account_id = v_lote.account_id and cl.company_id is not distinct from v_lote.company_id and cl.centro = c.centro', 1),
      ('public.lab_confirmar_centro(uuid,text,uuid)',
       'insert into public.lab_centro_local (account_id, centro, location_id, confirmado_por)',
       'insert into public.lab_centro_local (account_id, company_id, centro, location_id, confirmado_por)', 1),
      ('public.lab_confirmar_centro(uuid,text,uuid)',
       'values (v_lote.account_id, btrim(p_centro), p_location_id, auth.uid())',
       'values (v_lote.account_id, v_lote.company_id, btrim(p_centro), p_location_id, auth.uid())', 1),
      ('public.lab_confirmar_centro(uuid,text,uuid)',
       'on conflict (account_id, centro) do update',
       'on conflict (account_id, company_id, centro) do update', 1),
      ('public.lab_centros_del_lote(uuid)',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) then',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) or not public._acc_ve_empresa(v_lote.company_id) then', 1),
      ('public.lab_confirmar_centro(uuid,text,uuid)',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) then',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) or not public._acc_ve_empresa(v_lote.company_id) then', 1),
      ('public.lab_import_cargar_filas(uuid,text,integer,jsonb)',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) then',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) or not public._acc_ve_empresa(v_lote.company_id) then', 1),
      ('public.lab_import_terminar_filas(uuid,jsonb)',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) then',
       'if v_lote.id is null or not public.current_user_is_admin_of(v_lote.account_id) or not public._acc_ve_empresa(v_lote.company_id) then', 1),
      ('public.lab_import_leer_cabeceras(uuid,text,text,jsonb,jsonb)',
       'if p_account_id is null or not public.current_user_is_admin_of(p_account_id) then',
       'if p_account_id is null or not public.current_user_is_admin_of(p_account_id) or not public._acc_ve_empresa(public._lab_empresa_unica(p_account_id)) then', 1),
      -- Una nómina sin casar solo se asigna a un trabajador de SU empresa.
      ('public.resolve_payroll_inbox(uuid,uuid)',
       'if not current_user_is_admin_of(r.account_id) then',
       'if not current_user_is_admin_of(r.account_id) or not public._acc_ve_empresa(r.company_id) then', 1),
      ('public.resolve_payroll_inbox(uuid,uuid)',
       'if r.period_year is null or r.period_month is null then',
       E'if r.company_id is not null and exists (select 1 from public.employees x where x.id = p_employee_id and x.company_id is distinct from r.company_id) then\n    raise exception ''La nómina es de otra empresa que ese trabajador'';\n  end if;\n  if r.period_year is null or r.period_month is null then', 1),
      -- El administrador solo ficha a mano o corrige a quien ve.
      ('public.add_manual_clock_entry(uuid,text,timestamp with time zone,text,text,boolean)',
       'not (public.current_user_is_admin_of(v_acct)',
       'not ((public.current_user_is_admin_of(v_acct) and public.current_user_ve_persona(p_employee_id, v_acct))', 1),
      ('public._puede_corregir(uuid,uuid)',
       'select public.current_user_is_admin_of(p_account_id)',
       'select (public.current_user_is_admin_of(p_account_id) and public.current_user_ve_persona(p_employee_id, p_account_id))', 1),
      -- Formación por cuenta: solo los trabajadores de las empresas que ve.
      -- B3 (revisión): con empresa en la nómina manda la empresa; el criterio antiguo por local queda para las nóminas sin empresa.
      ('public.fuente_nominas_mes_v1(uuid,date)',
       'and (e.location_id = any(coalesce(v_locales, ''{}''::uuid[])) or (e.location_id is null and v_una))',
       'and (p.company_id = p_empresa or (p.company_id is null and (e.location_id = any(coalesce(v_locales, ''{}''::uuid[])) or (e.location_id is null and v_una))))', 1),
      -- B1 (revisión): los PDF de nóminas y contratos (bucket employee-documents) también por empresa.
      ('public._documento_trabajador_puede(text,boolean)',
       'if p_escribir then return public.current_user_is_admin_of(v_cuenta); end if;',
       'if p_escribir then return public.current_user_is_admin_of(v_cuenta) and public._acc_ve_empresa_de(v_emp); end if;', 1),
      ('public._documento_trabajador_puede(text,boolean)',
       'return public.current_user_is_admin_of(v_cuenta) or public.current_user_is_employee(v_emp, v_cuenta);',
       'return (public.current_user_is_admin_of(v_cuenta) and public._acc_ve_empresa_de(v_emp)) or public.current_user_is_employee(v_emp, v_cuenta);', 1),
      ('public._documento_trabajador_puede(text,boolean)',
       '-- L1a: la bandeja de nóminas, solo el administrador (lee y escribe).',
       '-- L1a: la bandeja de nóminas, solo el administrador (lee y escribe). LSE1a: con límite de empresas, solo los archivos de las suyas.' || chr(10) || '    if not (public._acc_libre() or public._acc_todas()) and not exists (select 1 from public.payroll_inbox pi where pi.account_id = v_cuenta and pi.file_path = p_name and public._acc_ve_empresa(pi.company_id)) then return false; end if;', 1),
      -- B2 (revisión): el enlace para la Inspección, solo de trabajadores de las empresas que lleva.
      ('public.crear_enlace_inspeccion(uuid,date,date,integer)',
       'if v_acct is null or not public.current_user_is_admin_of(v_acct) then',
       'if v_acct is null or not public.current_user_is_admin_of(v_acct) or not public._acc_ve_empresa_de(p_employee_id) then', 1),
      ('public.revocar_enlace_inspeccion(text)',
       'if x.token is null or not public.current_user_is_admin_of(x.account_id) then',
       'if x.token is null or not public.current_user_is_admin_of(x.account_id) or not public._acc_ve_empresa_de(x.employee_id) then', 1),
      -- B4 (revisión): «Sin centro en Cegid» busca a la persona por NIF dentro de la empresa del lote.
      ('public.lab_centros_del_lote(uuid)',
       'from public.employees e where e.account_id = v_lote.account_id',
       'from public.employees e where e.account_id = v_lote.account_id and e.company_id is not distinct from v_lote.company_id', 1),
      -- I3 (revisión): encender o apagar la firma es de la cuenta entera: solo quien lleva todas las empresas.
      ('public.firma_registro_mes_pedir(uuid,boolean)',
       'if not public.current_user_is_admin_of(p_account_id) then',
       'if not public.current_user_is_admin_of(p_account_id) or not (public._acc_libre() or public._acc_todas()) then', 1),
      ('public.training_compliance_matrix(uuid,uuid,boolean)',
       'from public.employees e', 'from (select x.* from public.employees x where public._acc_ve_empresa(x.company_id)) e', 1),
      ('public.training_course_summary(uuid)',
       'from public.employees e', 'from (select x.* from public.employees x where public._acc_ve_empresa(x.company_id)) e', 1),
      ('public.training_data_health(uuid)',
       'from public.employees e', 'from (select x.* from public.employees x where public._acc_ve_empresa(x.company_id)) e', 1),
      ('public.training_gaps(uuid,integer)',
       'from public.employees e', 'from (select x.* from public.employees x where public._acc_ve_empresa(x.company_id)) e', 1)
) as t(firma, antes, despues, veces)
  loop
    v_def := pg_get_functiondef(p.firma::regprocedure);
    v_n := (length(v_def) - length(replace(v_def, p.despues, ''))) / length(p.despues);
    if v_n <> p.veces then
      raise exception 'LSE1a (vuelta atrás): % tiene % veces «%» y se esperaban %', p.firma, v_n, p.despues, p.veces using errcode = 'P0001';
    end if;
    execute replace(v_def, p.despues, p.antes);
  end loop;
end $parches$;

-- 2 · current_user_ve_persona, como estaba (del respaldo, byte a byte).
select public._restaurar_funcion('public.current_user_ve_persona(uuid,uuid)', '20261226T2300_a7r6lw_lse1a_trabajador_por_empresa');

-- 3 · Las políticas, como estaban.
do $$
declare t text;
begin
  foreach t in array array['lab_persona','lab_contrato','lab_contrato_condicion','lab_persona_concepto','lab_modelo_145','lab_cambio','lab_centro_local','lab_import_lote','lab_import_fila'] loop
    execute format($f$alter policy acc_limite on public.%1$I
      using ((select public._acc_libre()) or (select public._acc_lee_tabla(%1$L)))
      with check ((select public._acc_libre()) or (select public._acc_lee_tabla(%1$L)))$f$, t);
  end loop;
  foreach t in array array['employees','payroll_cost','payroll_inbox'] loop
    execute format('drop policy if exists acc_limite on public.%I', t);
  end loop;
  foreach t in array array['clock_entries','clock_entry_audit','clock_correction_request','vacations','documents','employee_availability',
                           'employee_formations','employee_notifications','monthly_balance_closures','registro_jornada_firma',
                           'course_assignment','course_attempt','training_notice','clockout_reminder_log','training_path_progress','registro_jornada_enlace'] loop
    execute format('drop policy if exists acc_empresa on public.%I', t);
  end loop;
end $$;

-- 4 · Los disparadores y las columnas.
-- lab_centro_local vuelve a su clave (cuenta, centro): si mientras tanto dos empresas tomaron el mismo nombre de centro, PARA sin tocar nada.
drop index if exists public.lab_centro_local_empresa_uq;
alter table public.lab_centro_local drop constraint if exists lab_centro_local_pkey;
alter table public.lab_centro_local add constraint lab_centro_local_pkey primary key (account_id, centro);
alter table public.lab_centro_local drop column if exists id;
drop trigger if exists trg_lse1a_empresa on public.employees;
drop trigger if exists trg_lse1a_arrastra on public.employees;
drop trigger if exists trg_lse1a_empresa on public.lab_import_lote;
drop trigger if exists trg_lse1a_empresa on public.lab_centro_local;
drop trigger if exists trg_lse1a_empresa on public.payroll_inbox;
drop trigger if exists trg_lse1a_copia on public.lab_persona;
drop trigger if exists trg_lse1a_copia on public.lab_contrato;
drop trigger if exists trg_lse1a_copia on public.lab_persona_concepto;
drop trigger if exists trg_lse1a_copia on public.lab_modelo_145;
drop trigger if exists trg_lse1a_copia on public.lab_cambio;
drop trigger if exists trg_lse1a_copia on public.payroll_cost;
drop trigger if exists trg_lse1a_copia on public.lab_contrato_condicion;
drop function if exists public._lse1a_empresa_propia();
drop function if exists public._lse1a_empresa_copia();
drop function if exists public._lse1a_empresa_arrastra();
drop index if exists public.employees_company_idx;
drop index if exists public.lab_contrato_company_idx;
drop index if exists public.payroll_cost_company_idx;
alter table public.employees              drop column if exists company_id;
alter table public.lab_import_lote        drop column if exists company_id;
alter table public.lab_centro_local       drop column if exists company_id;
alter table public.payroll_inbox          drop column if exists company_id;
alter table public.lab_persona            drop column if exists company_id;
alter table public.lab_contrato           drop column if exists company_id;
alter table public.lab_contrato_condicion drop column if exists company_id;
alter table public.lab_persona_concepto   drop column if exists company_id;
alter table public.lab_modelo_145         drop column if exists company_id;
alter table public.lab_cambio             drop column if exists company_id;
alter table public.payroll_cost           drop column if exists company_id;
drop function if exists public._acc_ve_empresa_de(uuid);
drop function if exists public._acc_sin_limite();
drop function if exists public._acc_ve_empresa(uuid);
drop function if exists public._lab_empresa_unica(uuid);
