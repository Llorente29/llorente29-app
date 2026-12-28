-- supabase/migrations/20261229T0210_o8phjc_qbo_retencion_nominas.sql
--
-- QBO · LA RETENCIÓN DE LAS NÓMINAS DE OCTUBRE A DICIEMBRE, A SU CUENTA. Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF (T11).
-- Encargo de Julio, 28/12 («¿Paso la retención de las nóminas de octubre a diciembre a su cuenta?» «Sí, pásala tú»): UN asiento de 6.655,02 de la 47500000 a la
-- 47510015, con fecha de diciembre; las nóminas no se tocan.
--
-- Hasta septiembre las nóminas llevan la retención a la 47510015. Las tres últimas (8/7387, 8/7386 y 8/7385, traídas de ERP10) la llevaron a la 47500000, la
-- del IVA: 2.131,49 + 2.128,49 + 2.395,04. Un apunte por mes, con el tipo «trabajo», el modelo 111 y su base: la 640 entera de cada nómina, la misma que Sumied
-- toma de las que van bien (8.181,85 + 8.031,85 + 10.057,80 = 26.271,50). El 31/12, el día de la de diciembre: antes, la 4750 quedaría en negativo.
--
-- PARA, sin tocar nada, si algo no es lo medido el 28/12: una nómina que falta, cambia o ya lleva la 4751 (Julio la corrigió en ERP10), un saldo de la 4750 que
-- no son estos 6.655,02, otro apunte del trimestre que ya los pase, o el 111 del 4T ya presentado. Pasada dos veces, la segunda no hace nada.
--
-- autorizo: 20261229T0210_o8phjc_qbo_retencion_nominas.sql (encargo de Julio, 28/12).
-- Vuelta atrás: supabase/vuelta-atras/20261229T0210_o8phjc_qbo_retencion_nominas.down.sql, que lo ANULA con su contraasiento (un asiento validado no se borra) y
-- solo mientras no haya subido a ERP10, que es cuestión de minutos. Después, con «Anular» en el diario.
-- Va detrás de la 20261229T0200: sin ella, el 111 lo pondría con los profesionales y el 190 repetiría el sueldo.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Claude (encargo de Julio, 28/12)';
  v_concepto constant text := 'Retención de las nóminas de octubre a diciembre, a su cuenta';
  v_nominas constant jsonb := '[["6f8f665c-74c2-4f30-8686-2d66357b2bc3","2026-10-31",2131.49,8181.85,"octubre"],
                                ["f10acd34-727e-46a6-adbd-6bfb4ce6a9f4","2026-11-30",2128.49,8031.85,"noviembre"],
                                ["d9c1c5ef-6ad7-406b-839f-706336ad9075","2026-12-31",2395.04,10057.80,"diciembre"]]';
  v_n int; v_saldo numeric; v_tipo uuid; v_r jsonb; v_lineas jsonb;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · retención de nóminas: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and source_type = 'manual' and entry_date = date '2026-12-31' and concept = v_concepto and status <> 'anulado') then
    raise notice 'QBO · retención de nóminas: el asiento ya está: nada que hacer.'; return;
  end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Las tres nóminas, como se midieron: su fecha, su retención en la 47500000, su sueldo en la 640 y nada en la 4751.
  select count(*) into v_n from jsonb_array_elements(v_nominas) n
    join public.journal_entry j on j.id = (n ->> 0)::uuid and j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date = (n ->> 1)::date
   where (n ->> 2)::numeric = (select sum(l.credit - l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = '47500000')
     and (n ->> 3)::numeric = (select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code like '640%')
     and not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code like '4751%');
  if v_n <> 3 then raise exception 'QBO · retención de nóminas: solo % de las 3 nóminas están como se midieron. No se toca nada.', v_n; end if;
  -- La 47500000 no tiene más que eso.
  select coalesce(sum(l.credit - l.debit), 0) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '47500000';
  if v_saldo <> 6655.02 then raise exception 'QBO · retención de nóminas: la 47500000 tiene % y se esperaban 6.655,02. No se toca nada.', v_saldo; end if;
  -- Nadie las ha pasado ya: en el trimestre, ningún otro asiento junta la 4750 y la 4751.
  if exists (select 1 from public.journal_entry j where j.company_id = v_e and j.source_type <> 'reversal' and j.status in ('validado', 'propuesto', 'borrador') and j.entry_date between date '2026-10-01' and date '2026-12-31'
                and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code like '4750%')
                and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code like '4751%')) then
    raise exception 'QBO · retención de nóminas: ya hay un asiento entre la 4750 y la 4751 en el trimestre. No se toca nada.';
  end if;
  if exists (select 1 from public.tax_return where company_id = v_e and form_code in ('111', '190') and fiscal_year = 2026 and period in ('4T', '0A') and status not in ('pending', 'draft', 'reviewed')) then
    raise exception 'QBO · retención de nóminas: el 111 del 4T o el 190 ya están presentados. No se toca nada.';
  end if;
  select id into strict v_tipo from public.withholding_rate where code = 'trabajo' and is_system and filed_in = '111' and valid_to is null;

  select jsonb_agg(x.l order by x.o) into v_lineas from (
    select o as o, jsonb_build_object('cuenta', '47500000', 'debe', (n ->> 2)::numeric, 'haber', 0, 'concepto', 'Retención de la nómina de ' || (n ->> 4), 'comun', true) as l
      from jsonb_array_elements(v_nominas) with ordinality t(n, o)
    union all
    select 10 + o, jsonb_build_object('cuenta', '47510015', 'debe', 0, 'haber', (n ->> 2)::numeric, 'concepto', 'Retención de la nómina de ' || (n ->> 4), 'comun', true,
                                      'retencion', jsonb_build_object('tipo_id', v_tipo, 'base', (n ->> 3)::numeric, 'modelo', '111'))
      from jsonb_array_elements(v_nominas) with ordinality t(n, o)) x;
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', '2026-12-31', 'series', 3, 'concepto', v_concepto, 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', 'Las nóminas 8/7387, 8/7386 y 8/7385 la llevaron a la 47500000, la del IVA.', 'razones', '[]'::jsonb),
    v_lineas, '{}'::jsonb, v_quien, null);
  perform public._journal_entry_validar((v_r ->> 'id')::uuid, v_quien);

  -- Lo que queda: la 47500000 a cero, y la 47510015 con 6.655,02 más.
  select coalesce(sum(l.credit - l.debit), 0) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '47500000';
  if v_saldo <> 0 or not exists (select 1 from public.journal_entry j where j.id = (v_r ->> 'id')::uuid and j.status = 'validado' and j.entry_date = date '2026-12-31') then
    raise exception 'QBO · retención de nóminas: el asiento no ha quedado como se esperaba (47500000: %).', v_saldo;
  end if;
end $$;
