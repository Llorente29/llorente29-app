-- Vuelta atrás de 20261229T0210 (o8phjc): ANULA el asiento de la retención de las nóminas de QBO con su contraasiento, como journal_entry_anular (que pide la sesión de un
-- administrador). No lo borra. Si ya ha subido a ERP10, para: allí no se quita solo; se anula en el diario y en ERP10. Va antes que la de la 20261229T0200.
do $$
declare v_e public.journal_entry; v_nuevo uuid; v_quien constant text := 'Claude (vuelta atrás de la 20261229T0210)'; v_motivo constant text := 'vuelta atrás de la retención de las nóminas';
begin
  select * into v_e from public.journal_entry where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and source_type = 'manual' and entry_date = date '2026-12-31'
     and concept = 'Retención de las nóminas de octubre a diciembre, a su cuenta' and status = 'validado' for update;
  if v_e.id is null then raise notice 'Retención de nóminas: no hay asiento que anular.'; return; end if;
  if exists (select 1 from public.conta_erp10_salida_partida where entry_id = v_e.id) or exists (select 1 from public.conta_erp10_envio where entry_id = v_e.id) then
    raise exception 'Retención de nóminas: el asiento ya está en ERP10 o subiendo: se anula en el diario y en ERP10, no aquí.';
  end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, source_id, status, reverses_entry_id, created_by_name)
  values (v_e.account_id, v_e.company_id, v_e.fiscal_year_id, v_e.series, v_e.entry_date, format('Anula Banco nº %s: %s', v_e.number, v_motivo), 'reversal', v_e.id, 'borrador', v_e.id, v_quien)
  returning id into v_nuevo;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, is_common, withholding_rate_id, withholding_base, withholding_model)
  select account_id, company_id, v_nuevo, position, company_account_id, credit, debit, concept, is_common, withholding_rate_id, withholding_base, withholding_model
    from public.journal_line where entry_id = v_e.id;
  perform public._journal_entry_validar(v_nuevo, v_quien);
  update public.journal_entry set status = 'anulado', voided_by_entry_id = v_nuevo, voided_at = now(), voided_by_name = v_quien, void_reason = v_motivo where id = v_e.id;
end $$;
