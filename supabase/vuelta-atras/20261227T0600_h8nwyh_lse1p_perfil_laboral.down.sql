-- supabase/vuelta-atras/20261227T0600_h8nwyh_lse1p_perfil_laboral.down.sql
-- Vuelta atrás de la LSE1p: funciones como estaban, políticas como estaban y fuera lo clasificado a mano.
set local lock_timeout = '10s';
select public._restaurar_funcion('public.add_manual_clock_entry(uuid,text,timestamp with time zone,text,text,boolean)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public._puede_corregir(uuid,uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.crear_enlace_inspeccion(uuid,date,date,integer)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.revocar_enlace_inspeccion(text)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.export_gestoria_mensual(uuid,date,date)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.close_month_balance(uuid,text,date,date)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.apply_inferred_availability(uuid,uuid,boolean)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.jornadas_para_revisar(uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.kiosko_con_pin(uuid[])', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.kiosko_comprobar_pin(uuid,text)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.notify_employee_courses(uuid,uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.release_next_phase(uuid,uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.release_phase_for_group(uuid,uuid,text,uuid,text)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.training_compliance_matrix(uuid,uuid,boolean)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.training_course_summary(uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.training_data_health(uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.training_gaps(uuid,integer)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.verify_practical_items(uuid,jsonb,text)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.resolve_payroll_inbox(uuid,uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public._documento_trabajador_puede(text,boolean)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.get_effective_permissions(uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public._clock_entry_quien_y_hora()', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.resolve_clock_correction(uuid,boolean,text,text)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.release_specific_phase(uuid,uuid,text,uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.sync_phase_assignments(uuid,uuid,text)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
select public._restaurar_funcion('public.current_user_ve_persona(uuid,uuid)', '20261227T0600_h8nwyh_lse1p_perfil_laboral');
drop policy if exists lab_leer on public.payroll_cost;
drop policy if exists lab_leer on public.payroll_inbox;
drop policy if exists lab_leer on public.registro_jornada_enlace;
drop policy if exists lab_leer on public.documents;
drop policy if exists lab_leer on public.vacations;
drop policy if exists lab_leer on public.clockout_reminder_log;
drop policy if exists lab_leer on public.course_attempt;
drop policy if exists lab_leer on public.training_notice;
drop policy if exists lab_leer on public.training_path_progress;
drop policy if exists lab_leer on public.course_assignment;
drop policy if exists lab_leer on public.course;
drop policy if exists lab_leer on public.training_path;
drop policy if exists lab_leer on public.course_section;
drop policy if exists lab_leer on public.course_question;
drop policy if exists lab_leer on public.course_practical_item;
drop policy if exists lab_leer on public.course_option;
drop policy if exists lab_leer on public.training_path_item;
drop policy if exists lab_leer on public.course_certificate;
drop policy if exists lab_leer on public.course_signature;
drop policy if exists lab_leer on public.course_practical_check;
drop policy if exists lab_crear on public.employees;
drop policy if exists lab_cambiar on public.employees;
drop policy if exists lab_borrar on public.employees;
drop policy if exists lab_crear on public.locations;
drop policy if exists lab_cambiar on public.locations;
drop policy if exists lab_borrar on public.locations;
drop policy if exists lab_crear on public.payroll_cost;
drop policy if exists lab_cambiar on public.payroll_cost;
drop policy if exists lab_borrar on public.payroll_cost;
drop policy if exists lab_crear on public.payroll_inbox;
drop policy if exists lab_cambiar on public.payroll_inbox;
drop policy if exists lab_borrar on public.payroll_inbox;
drop policy if exists lab_crear on public.documents;
drop policy if exists lab_cambiar on public.documents;
drop policy if exists lab_borrar on public.documents;
drop policy if exists lab_crear on public.schedules;
drop policy if exists lab_cambiar on public.schedules;
drop policy if exists lab_borrar on public.schedules;
drop policy if exists lab_crear on public.shift_templates;
drop policy if exists lab_cambiar on public.shift_templates;
drop policy if exists lab_borrar on public.shift_templates;
drop policy if exists lab_crear on public.open_shifts;
drop policy if exists lab_cambiar on public.open_shifts;
drop policy if exists lab_borrar on public.open_shifts;
drop policy if exists lab_crear on public.course_assignment;
drop policy if exists lab_cambiar on public.course_assignment;
drop policy if exists lab_borrar on public.course_assignment;
drop policy if exists lab_crear on public.shift_swap_requests;
drop policy if exists lab_cambiar on public.shift_swap_requests;
drop policy if exists lab_borrar on public.shift_swap_requests;
drop policy if exists lab_crear on public.vacation_settings;
drop policy if exists lab_cambiar on public.vacation_settings;
drop policy if exists lab_borrar on public.vacation_settings;
drop policy if exists lab_crear on public.staff_role;
drop policy if exists lab_cambiar on public.staff_role;
drop policy if exists lab_borrar on public.staff_role;
drop policy if exists lab_crear on public.course;
drop policy if exists lab_cambiar on public.course;
drop policy if exists lab_borrar on public.course;
drop policy if exists lab_crear on public.training_path;
drop policy if exists lab_cambiar on public.training_path;
drop policy if exists lab_borrar on public.training_path;
drop policy if exists lab_crear on public.course_section;
drop policy if exists lab_cambiar on public.course_section;
drop policy if exists lab_borrar on public.course_section;
drop policy if exists lab_crear on public.course_question;
drop policy if exists lab_cambiar on public.course_question;
drop policy if exists lab_borrar on public.course_question;
drop policy if exists lab_crear on public.course_practical_item;
drop policy if exists lab_cambiar on public.course_practical_item;
drop policy if exists lab_borrar on public.course_practical_item;
drop policy if exists lab_crear on public.course_option;
drop policy if exists lab_cambiar on public.course_option;
drop policy if exists lab_borrar on public.course_option;
drop policy if exists lab_crear on public.training_path_item;
drop policy if exists lab_cambiar on public.training_path_item;
drop policy if exists lab_borrar on public.training_path_item;
drop policy if exists lab_crear on public.vacations;
drop policy if exists lab_cambiar on public.vacations;
drop policy if exists lab_borrar on public.vacations;
drop policy if exists lab_crear on public.employee_availability;
drop policy if exists lab_cambiar on public.employee_availability;
drop policy if exists lab_borrar on public.employee_availability;
drop policy if exists lab_crear on public.employee_formations;
drop policy if exists lab_cambiar on public.employee_formations;
drop policy if exists lab_borrar on public.employee_formations;
drop policy if exists lab_crear on public.employee_notifications;
drop policy if exists lab_cambiar on public.employee_notifications;
drop policy if exists lab_borrar on public.employee_notifications;
drop policy if exists lab_crear on public.monthly_balance_closures;
drop policy if exists lab_cambiar on public.monthly_balance_closures;
drop policy if exists lab_borrar on public.monthly_balance_closures;
drop policy if exists lab_crear on public.training_notice;
drop policy if exists lab_cambiar on public.training_notice;
drop policy if exists lab_borrar on public.training_notice;
drop policy if exists lab_crear on public.training_path_progress;
drop policy if exists lab_cambiar on public.training_path_progress;
drop policy if exists lab_borrar on public.training_path_progress;
drop policy if exists lab_crear on public.open_shift_requests;
drop policy if exists lab_cambiar on public.open_shift_requests;
drop policy if exists lab_borrar on public.open_shift_requests;
do $almacen$ begin
if to_regclass('storage.objects') is not null then
  drop policy if exists lab_curso_fotos on storage.objects;
  drop policy if exists lab_certificados on storage.objects;
  drop policy if exists acc_borrar_personal on storage.objects;
end if;
end $almacen$;
alter policy acc_empresa on public.clock_entries
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.clock_entry_audit
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.clock_correction_request
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.vacations
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.documents
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.employee_availability
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.employee_formations
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.employee_notifications
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.monthly_balance_closures
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.registro_jornada_firma
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.course_attempt
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.training_notice
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.clockout_reminder_log
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.training_path_progress
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.registro_jornada_enlace
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.open_shift_requests
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
alter policy acc_empresa on public.schedules
  using ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id));
alter policy acc_empresa on public.shift_templates
  using ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id));
alter policy acc_empresa on public.open_shifts
  using ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id));
alter policy acc_empresa on public.course_assignment
  using ((select public._acc_libre()) or (public._acc_ve_empresa_de(employee_id) and public._acc_ve_empresa_de_centro(location_id)))
  with check ((select public._acc_libre()) or (public._acc_ve_empresa_de(employee_id) and public._acc_ve_empresa_de_centro(location_id)));
alter policy acc_limite on public.employees
  using ((select public._acc_libre()) or public.current_user_is_employee(id, account_id) or public._acc_ve_empresa(company_id))
  with check ((select public._acc_libre()) or public.current_user_is_employee(id, account_id) or public._acc_ve_empresa(company_id));
alter policy acc_limite on public.payroll_cost
  using ((select public._acc_libre()) or public.current_user_is_employee(employee_id, account_id) or public._acc_ve_empresa(company_id))
  with check ((select public._acc_libre()) or public.current_user_is_employee(employee_id, account_id) or public._acc_ve_empresa(company_id));
alter policy acc_limite on public.payroll_inbox
  using ((select public._acc_libre()) or public._acc_ve_empresa(company_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa(company_id));
drop policy if exists acc_empresa on public.shift_swap_requests;
drop policy if exists acc_empresa on public.vacation_settings;
drop policy if exists acc_empresa on public.staff_role;
drop policy if exists acc_crear on public.course;
drop policy if exists acc_cambiar on public.course;
drop policy if exists acc_borrar on public.course;
drop policy if exists acc_crear on public.course_section;
drop policy if exists acc_cambiar on public.course_section;
drop policy if exists acc_borrar on public.course_section;
drop policy if exists acc_crear on public.course_question;
drop policy if exists acc_cambiar on public.course_question;
drop policy if exists acc_borrar on public.course_question;
drop policy if exists acc_crear on public.course_option;
drop policy if exists acc_cambiar on public.course_option;
drop policy if exists acc_borrar on public.course_option;
drop policy if exists acc_crear on public.course_practical_item;
drop policy if exists acc_cambiar on public.course_practical_item;
drop policy if exists acc_borrar on public.course_practical_item;
drop policy if exists acc_crear on public.training_path;
drop policy if exists acc_cambiar on public.training_path;
drop policy if exists acc_borrar on public.training_path;
drop policy if exists acc_crear on public.training_path_item;
drop policy if exists acc_cambiar on public.training_path_item;
drop policy if exists acc_borrar on public.training_path_item;
drop policy if exists acc_crear on public.course_assignment;
drop policy if exists acc_cambiar on public.course_assignment;
drop policy if exists acc_borrar on public.course_assignment;
delete from public.conta_acceso_recurso where origen = 'mano' and apartado = 'laboral' and ((tipo = 'tabla' and recurso in ('employees', 'payroll_cost', 'payroll_inbox', 'clock_entries', 'clock_entry_audit', 'clock_correction_request', 'vacations', 'documents', 'employee_availability', 'employee_formations', 'employee_notifications', 'monthly_balance_closures', 'registro_jornada_firma', 'registro_jornada_enlace', 'course_assignment', 'course_attempt', 'training_notice', 'clockout_reminder_log', 'training_path_progress', 'locations', 'schedules', 'shift_templates', 'open_shifts', 'open_shift_requests', 'shift_swap_requests', 'course', 'course_section', 'course_question', 'course_option', 'course_practical_item', 'course_practical_check', 'course_signature', 'course_certificate', 'training_path', 'training_path_item', 'vacation_settings', 'staff_role'))
  or (tipo = 'rpc' and recurso in ('compute_employee_balance', 'employee_clock_status', 'employee_daily_detail', 'team_hours_summary', 'team_worked_shifts', 'team_compliance_scan', 'registro_jornada_mensual', 'registro_jornada_totales', 'informe_registro_jornada', 'informe_por_enlace', 'jornadas_para_revisar', 'training_compliance_matrix', 'training_course_summary', 'training_data_health', 'training_gaps', 'export_gestoria_mensual', 'kiosko_con_pin', 'propose_schedule', 'propose_schedule_rest', 'generate_week_schedule', 'infer_employee_availability', '_cuenta_activa', '_acc_libre', '_acc_ve_empresa', 'kiosko_comprobar_pin', 'add_manual_clock_entry', 'edit_clock_entry', 'request_clock_correction', 'resolve_clock_correction', 'release_next_phase', 'release_phase_for_group', 'notify_employee_courses', 'verify_practical_items', 'apply_inferred_availability', 'crear_enlace_inspeccion', 'revocar_enlace_inspeccion', 'close_month_balance', 'resolve_payroll_inbox', 'lab_puedo_gestionar', 'void_clock_entry')));
drop function if exists public.lab_puedo_gestionar();
drop function if exists public._lab_puede_intento(uuid,int);
drop function if exists public._lab_puede_formacion(uuid,uuid,uuid,int);
drop function if exists public._lab_puede_centro(uuid,uuid,int);
drop function if exists public._lab_puede_de(uuid,int);
drop function if exists public._lab_puede_fila(uuid,uuid,int);
drop function if exists public._lab_puede(uuid,uuid,int);
drop function if exists public._lab_en_cuenta(uuid,int);
drop function if exists public._lab_activo(int);
drop function if exists public._lab_propio(uuid);
