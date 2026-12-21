-- supabase/migrations/20261221T0030_cav_corregir_asiento.sql
--
-- CAV · «Corregir» un asiento validado de una vez (Julio, 21/12: «un asiento validado, si detectas el error y no afecta
-- a impuestos, debería haber alguna forma de modificar»). Lo validado sigue sin tocarse (CCom 29, journal_entry_inalterable):
-- corregir es ANULAR con su contraasiento y VALIDAR la copia buena, las dos cosas en la misma transacción. Si una falla,
-- no se hace ninguna. La cadena de huellas la llevan las funciones de siempre (journal_entry_anular y
-- journal_entry_validar), que esta no cambia.
--
-- Solo AÑADE (nada de lo que existe cambia):
--   1. conta_asiento_corregido: qué asiento se corrigió con qué contraasiento y con qué asiento bueno, quién y por qué.
--   2. _conta_asiento_toca_impuestos(asiento): la primera línea que toca el IVA o las retenciones, en palabras, o null.
--   3. journal_entry_se_puede_corregir(asiento): si se puede y, si no, por qué y qué hacer. Solo un asiento escrito a
--      mano (o desde un predefinido), validado, que no sea un contraasiento, que no pague ni cobre un documento, sin IVA
--      ni retenciones, con su mes y su ejercicio abiertos, sin haber salido a Diez ni a ERP10, con la cadena íntegra y
--      quien lo pide administrador de la cuenta (el mismo que puede anular).
--   4. journal_entry_corregir(asiento, copia, motivo, quién): la copia es un borrador a mano de la misma empresa, sin
--      IVA ni retenciones y distinto del asiento. El contraasiento va en la fecha del asiento (su mes está abierto).
--
-- Nada en el camino del pedido. El real lo lanza Julio. Vuelta atrás: quita las tres funciones y la tabla.

-- 1 · El registro ----------------------------------------------------------------------------------------------------
create table if not exists public.conta_asiento_corregido (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.accounts(id) on delete cascade,
  company_id        uuid not null references public.company(id) on delete cascade,
  original_id       uuid not null references public.journal_entry(id),
  contraasiento_id  uuid not null references public.journal_entry(id),
  nuevo_id          uuid not null references public.journal_entry(id),
  motivo            text not null,
  quien             text not null,
  at                timestamptz not null default now()
);
comment on table public.conta_asiento_corregido is
  'CAV · Cada «Corregir» de un asiento validado: el asiento anulado, su contraasiento y el asiento bueno que lo sustituye, validados en la misma transacción.';
create unique index if not exists uq_conta_asiento_corregido_original on public.conta_asiento_corregido (original_id);
create index if not exists idx_conta_asiento_corregido_nuevo on public.conta_asiento_corregido (nuevo_id);
alter table public.conta_asiento_corregido enable row level security;
drop policy if exists conta_asiento_corregido_leer on public.conta_asiento_corregido;
create policy conta_asiento_corregido_leer on public.conta_asiento_corregido for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_asiento_corregido from anon, authenticated;
grant select on table public.conta_asiento_corregido to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'conta_lectura') then
    grant select on table public.conta_asiento_corregido to conta_lectura;
  end if;
end $$;

-- 2 · ¿Toca impuestos? -----------------------------------------------------------------------------------------------
-- Una línea con tipo de IVA, base, libro de IVA o retención, o una cuenta de la Hacienda del IVA y las retenciones
-- (470·IVA, 472, 473, 4750, 4751, 477).
create or replace function public._conta_asiento_toca_impuestos(p_asiento uuid)
returns text language sql stable security definer set search_path = public as $function$
  select case
           when l.withholding_rate_id is not null or l.withholding_base is not null or c.code like '473%' or c.code like '4751%'
             then format('su apunte de la %s lleva una retención', c.code)
           else format('su apunte de la %s lleva IVA', c.code)
         end
    from public.journal_line l
    join public.company_account c on c.id = l.company_account_id
   where l.entry_id = p_asiento
     and (l.tax_rate_id is not null or l.tax_base is not null or l.vat_book is not null
          or l.withholding_rate_id is not null or l.withholding_base is not null
          or c.code like '4700%' or c.code like '472%' or c.code like '473%' or c.code like '4750%' or c.code like '4751%' or c.code like '477%')
   order by l.position
   limit 1
$function$;
comment on function public._conta_asiento_toca_impuestos(uuid) is
  'CAV · La primera línea del asiento que toca el IVA o las retenciones, dicha en palabras, o null si no toca ninguna.';
revoke all on function public._conta_asiento_toca_impuestos(uuid) from public, anon, authenticated;
grant execute on function public._conta_asiento_toca_impuestos(uuid) to service_role;

-- 3 · ¿Se puede corregir? --------------------------------------------------------------------------------------------
create or replace function public.journal_entry_se_puede_corregir(p_asiento uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $function$
declare
  e public.journal_entry; y public.fiscal_year; v_no text; v_imp text;
begin
  select * into e from public.journal_entry where id = p_asiento;
  if e.id is null or not public.belongs_to_account(e.account_id) then
    return jsonb_build_object('puede', false, 'porque', 'Ese asiento no está.');
  end if;
  if e.status <> 'validado' then
    v_no := 'Solo se corrige un asiento validado. Uno sin validar se cambia directamente.';
  elsif e.source_type = 'reversal' then
    v_no := 'Un contraasiento no se corrige: si hace falta, se hace el asiento bueno.';
  elsif not public.current_user_is_admin_of(e.account_id) then
    v_no := 'Solo un administrador de la cuenta corrige asientos validados.';
  elsif e.source_type not in ('manual', 'template') then
    v_no := case e.source_type
              when 'supplier_invoice' then 'Es el asiento de una factura recibida: se cambia desde la factura, con «Modificar».'
              when 'customer_invoice' then 'Es el asiento de una factura emitida: se corrige desde la factura, con «Corregir».'
              when 'bank' then 'Es el asiento de un movimiento del banco: se cambia en Bancos, con «Modificar».'
              else 'Este asiento lo hizo la aplicación desde su documento: se corrige en el documento o, si no, se anula.'
            end;
  elsif exists (select 1 from public.bank_match m where m.journal_entry_id = e.id and m.status = 'vivo') then
    v_no := 'Está conciliado con un movimiento del banco: se cambia en Bancos, con «Modificar».';
  elsif exists (select 1 from public.customer_invoice_payment p where p.entry_id = e.id)
     or exists (select 1 from public.supplier_invoice_payment p where p.entry_id = e.id)
     or exists (select 1 from public.customer_invoice i where i.entry_id = e.id and i.status <> 'borrador') then
    v_no := 'Paga o cobra una factura: se corrige desde la factura o, si no, se anula.';
  end if;
  if v_no is null then
    v_imp := public._conta_asiento_toca_impuestos(e.id);
    if v_imp is not null then
      v_no := format('No se corrige de una vez porque %s: anúlalo y hazlo de nuevo, para que el cambio pase por sus libros.', v_imp);
    end if;
  end if;
  if v_no is null then
    select * into y from public.fiscal_year where id = e.fiscal_year_id;
    if y.status is distinct from 'open' then
      v_no := format('El ejercicio %s está cerrado: este asiento ya no se corrige.', coalesce(y.code, ''));
    -- Cualquier cierre del mes, también el que pone una persona (que conta_mes_cerrado solo marca): corregir de una vez
    -- es para un mes que nadie ha dado por terminado.
    elsif exists (select 1 from public.fiscal_period_lock k where k.company_id = e.company_id
                     and k.month = date_trunc('month', e.entry_date)::date and k.reopened_at is null) then
      v_no := format('El mes de %s está cerrado: reábrelo para corregirlo, o anúlalo y hazlo de nuevo.', to_char(e.entry_date, 'MM/YYYY'));
    end if;
  end if;
  if v_no is null and (exists (select 1 from public.external_send x where x.entry_id = e.id and x.status in ('enviado', 'enlazado'))
                       or exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = e.id)
                       or exists (select 1 from public.conta_erp10_envio x where x.entry_id = e.id)) then
    v_no := 'Ya salió a Diez o a ERP10: anúlalo, para que su contraasiento salga también allí, y hazlo de nuevo.';
  end if;
  if v_no is null and public._conta_cadena_rota(e.company_id) <> 0 then
    v_no := 'La cadena de huellas de la empresa está rota: no se corrige nada hasta arreglarla.';
  end if;
  return jsonb_build_object('puede', v_no is null, 'porque', v_no, 'asiento', e.id, 'serie', e.series, 'numero', e.number);
end $function$;
comment on function public.journal_entry_se_puede_corregir(uuid) is
  'CAV · Si un asiento validado se corrige de una vez (anular y validar la copia buena) y, si no, por qué y por dónde va: sin IVA ni retenciones, escrito a mano, sin documento que pague o cobre, mes y ejercicio abiertos, fuera de Diez y ERP10, cadena íntegra, administrador.';
revoke all on function public.journal_entry_se_puede_corregir(uuid) from public, anon;
grant execute on function public.journal_entry_se_puede_corregir(uuid) to authenticated, service_role;

-- 4 · Corregir: anular y validar la copia, en la misma transacción ---------------------------------------------------
create or replace function public.journal_entry_corregir(p_asiento uuid, p_copia uuid, p_motivo text, p_quien_nombre text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $function$
declare
  e public.journal_entry; n public.journal_entry; v_se jsonb; v_quien text; v_imp text; v_a jsonb; v_v jsonb;
begin
  select * into e from public.journal_entry where id = p_asiento for update;
  v_se := public.journal_entry_se_puede_corregir(p_asiento);
  if not coalesce((v_se->>'puede')::boolean, false) then raise exception '%', v_se->>'porque' using errcode = '23514'; end if;
  if p_motivo is null or length(btrim(p_motivo)) = 0 then
    raise exception 'Para corregir hay que decir qué estaba mal.' using errcode = '23514';
  end if;
  select * into n from public.journal_entry where id = p_copia for update;
  if n.id is null or n.account_id <> e.account_id or n.company_id <> e.company_id then
    raise exception 'La copia corregida no está, o es de otra empresa.' using errcode = 'P0002';
  end if;
  if n.status <> 'borrador' or n.source_type <> 'manual' or n.id = e.id then
    raise exception 'La copia corregida tiene que ser un asiento nuevo a mano, sin validar.' using errcode = '23514';
  end if;
  v_imp := public._conta_asiento_toca_impuestos(n.id);
  if v_imp is not null then
    raise exception 'La copia no se valida así porque %: lo que toca impuestos se anula y se rehace.', v_imp using errcode = '23514';
  end if;
  if n.series = e.series and n.entry_date = e.entry_date and n.concept is not distinct from e.concept
     and (select coalesce(jsonb_agg(jsonb_build_array(company_account_id, debit, credit, concept, location_id, is_common, brand_id) order by position), '[]'::jsonb)
            from public.journal_line where entry_id = n.id)
       = (select coalesce(jsonb_agg(jsonb_build_array(company_account_id, debit, credit, concept, location_id, is_common, brand_id) order by position), '[]'::jsonb)
            from public.journal_line where entry_id = e.id) then
    raise exception 'La copia es igual que el asiento: cambia lo que estaba mal antes de guardar.' using errcode = '23514';
  end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');

  -- Primero el contraasiento, en la fecha del asiento (su mes está abierto); luego la copia buena. Si la copia no se
  -- valida (descuadre, fecha en un mes cerrado…), la excepción deshace también el contraasiento.
  v_a := public.journal_entry_anular(e.id, 'Corregido: ' || btrim(p_motivo), e.entry_date, v_quien);
  v_v := public.journal_entry_validar(n.id, v_quien);

  insert into public.conta_asiento_corregido (account_id, company_id, original_id, contraasiento_id, nuevo_id, motivo, quien)
  values (e.account_id, e.company_id, e.id, (v_a->>'contraasiento')::uuid, n.id, btrim(p_motivo), v_quien);

  return jsonb_build_object('anulado', e.id, 'numero_anulado', e.number, 'serie_anulado', e.series,
                            'contraasiento', v_a->'contraasiento', 'numero_contraasiento', v_a->'numero',
                            'nuevo', n.id, 'serie', v_v->'serie', 'numero', v_v->'numero');
end $function$;
comment on function public.journal_entry_corregir(uuid, uuid, text, text) is
  'CAV · «Corregir» un asiento validado: lo anula con su contraasiento (journal_entry_anular) y valida la copia buena (journal_entry_validar) en la misma transacción, y lo apunta en conta_asiento_corregido. Con las condiciones de journal_entry_se_puede_corregir.';
revoke all on function public.journal_entry_corregir(uuid, uuid, text, text) from public, anon;
grant execute on function public.journal_entry_corregir(uuid, uuid, text, text) to authenticated, service_role;
