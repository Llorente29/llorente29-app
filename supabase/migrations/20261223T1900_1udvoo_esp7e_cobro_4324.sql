-- supabase/migrations/20261223T1900_1udvoo_esp7e_cobro_4324.sql
--
-- ESP7e · EL COBRO 3/4324 DE QBO, COMO JULIO LO HA DEJADO EN ERP10 (23/12). Una empresa (58e574ec-…), un asiento de 84,70 del 04/11/2026.
-- La 1310 lo pasó de la 43000477 a la 43000290 porque ERP10 lo tenía así. Era una errata de ERP10: Julio la ha corregido allí el 23/12 (vuelve a la
-- 43000477, la del cliente de su factura) y Sumied se iguala. Es la misma corrección al revés. La ESP7 no lo iguala sola porque nació en Sumied.
-- Cambian la cuenta de una línea y el cliente del asiento y de sus dos líneas. Importe, fecha, número y factura a la que se aplica, no. Sin IVA.
-- PARA, sin tocar nada, si la última comparación con ERP10 no dice justo eso. La segunda vez no hace nada. Cada parada lleva su código (E7E01…).
--
-- destruye: update en journal_entry y journal_line de un asiento. Por eso pide autorizo. Copia en conta_erp10_cambio_hecho. Nada en el camino del pedido.
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261223_1udvoo_esp7e_cobro_4324_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261223_1udvoo_esp7e_cobro_4324_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261223T1900_1udvoo_esp7e_cobro_4324.down.sql

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; c_cobro constant uuid := '9aef36d6-3b97-4c6a-9260-30c8bd6d6b6d'; c_clave constant text := '2026|3|4324';
  c_quien constant text := 'Claude (corregido en ERP10 por Julio, 23/12)';
  v_c public.conta_erp10_cambio; v_n int; v_desde bigint; v_party uuid; v_cta uuid; v_antes jsonb;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'ESP7e · 1900: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.conta_erp10_cambio_hecho where company_id = v_e and clave = c_clave and pedido_por = c_quien) then raise notice 'ESP7e · 1900: ya estaba hecha.'; return; end if;

  -- Los candados de quien contabiliza, en su orden (como conta_erp10_cambio_igualar).
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e::text, 0));
  lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- LA GUARDA: ERP10 dice justo esto, y el asiento está como lo dejó la 1310.
  select * into v_c from public.conta_erp10_cambio where company_id = v_e and clave = c_clave for update;
  if v_c.entry_id is distinct from c_cobro or v_c.tipo <> 'cambiado' or v_c.estado <> 'consultar' or v_c.buscar or v_c.importe_sumied <> 84.70 or v_c.importe_erp10 <> 84.70
     or v_c.que <> 'la cuenta 43000290: -84,70 en Sumied, 0,00 en ERP10; la cuenta 43000477: 0,00 en Sumied, -84,70 en ERP10' then
    raise exception 'ESP7e · 1900: ERP10 no dice lo que se vio (%, %). No se toca nada.', v_c.estado, v_c.que using errcode = 'E7E01';
  end if;
  if not exists (select 1 from public.journal_entry where id = c_cobro and company_id = v_e and status = 'validado' and entry_date = '2026-11-04') then
    raise exception 'ESP7e · 1900: el asiento no está como se vio. No se toca nada.' using errcode = 'E7E02';
  end if;
  select a.id, k.entity_id::uuid into v_cta, v_party from public.company_account a join public.company_account_link k on k.company_account_id = a.id and k.entity = 'customer' and k.role = 'principal'
   where a.company_id = v_e and a.code = '43000477';
  -- El cliente de la cuenta es el de la factura que paga.
  if v_party is null or not exists (select 1 from public.customer_invoice_payment p join public.customer_invoice i on i.id = p.invoice_id
                                     where p.entry_id = c_cobro and p.amount = 84.70 and i.company_id = v_e and i.party_id = v_party and i.total = 84.70) then
    raise exception 'ESP7e · 1900: la 43000477 no es la del cliente de su factura. No se toca nada.' using errcode = 'E7E03';
  end if;

  v_antes := public._conta_erp10_cambio_copia(c_cobro);
  select chain_seq into v_desde from public.journal_entry where id = c_cobro;
  -- Solo en esta transacción, sin los candados de «inalterable» (como la ESP7, K12 y X26).
  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  alter table public.journal_line disable trigger trg_journal_line_inalterable;
  update public.journal_line l set party_id = v_party, company_account_id = case when a.code = '43000290' then v_cta else l.company_account_id end
    from public.company_account a where a.id = l.company_account_id and l.entry_id = c_cobro and ((a.code = '43000290' and l.credit = 84.70) or (a.code = '57200002' and l.debit = 84.70));
  get diagnostics v_n = row_count; if v_n <> 2 then raise exception 'ESP7e · 1900: el cobro no tiene las líneas que se vieron.' using errcode = 'E7E04'; end if;
  update public.journal_entry set party_id = v_party where id = c_cobro;
  perform public._conta_erp10_cambio_encadenar(v_e, v_desde);
  alter table public.journal_line enable trigger trg_journal_line_inalterable;
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;

  insert into public.conta_erp10_cambio_hecho (company_id, account_id, clave, tipo, fecha, numero, que, importe_antes, importe_despues, antes, despues, pedido_por)
  values (v_e, v_c.account_id, c_clave, 'cambiado', v_c.fecha, v_c.numero, v_c.que, v_c.importe_sumied, v_c.importe_erp10, v_antes, public._conta_erp10_cambio_copia(c_cobro), c_quien);
  update public.conta_erp10_cambio set estado = 'igualado', motivo = null, igualado_en = now(), pedido_por = c_quien, pedido_en = null, mirado_en = now() where company_id = v_e and clave = c_clave;

  -- LA COMPROBACIÓN.
  if (select string_agg(a.code || ':' || (l.debit - l.credit)::numeric(12,2), ' ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = c_cobro)
     is distinct from '43000477:-84.70 57200002:84.70' then
    raise exception 'ESP7e · 1900 · comprobación: el cobro no queda como en ERP10.' using errcode = 'E7E05';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'ESP7e · 1900 · comprobación: la cadena de huellas no cuadra.' using errcode = 'E7E06'; end if;
  raise notice 'ESP7e · 1900: el cobro 3/4324, como en ERP10.';
end $$;
