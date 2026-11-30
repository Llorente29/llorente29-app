-- supabase/migrations/20261130T2230_r23n_facturas_simplificadas.sql
-- cambia: public.conta_banco_decision · prueba: supabase/staging/sql/20261130_r23n_simplificadas_prueba.sql
-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261130_r23n_simplificadas_prueba.sql
-- cambia: public.conta_qbo_relacion_del_mes · prueba: supabase/staging/sql/20261130_r23n_simplificadas_prueba.sql
--
-- R23n (Julio, 30/11, 13:09 y 13:13) · LAS FACTURAS SIMPLIFICADAS DE QBO: serie nueva 2026/S, desde la S/1, sin destinatario
-- (Verifactu F2). Para los cobros que nadie sabe de quién son (o de quien no da NIF) y que QBO dice que se facturan igual:
-- en noviembre, 140 € (10/11), 86 € (23/11), 60 € (09/11, tarjeta) y 96,80 € (16/11, tarjeta). Cegid no tiene serie de
-- simplificadas: las emite Sumied.
--   1 · conta_banco_decision (CAMBIA): la decisión «simplificada» de un cobro del banco o con tarjeta (abonado) que aún no
--       está en ninguna línea: el texto de su línea (lo que sale en la factura) y una NOTA INTERNA (nota) con lo que se sabe
--       de quién pagó, que no sale en la factura. Un disparador (_conta_qbo_simplificada_fija) no deja cambiar ni quitar la
--       decisión de una simplificada ya emitida (la nota, sí).
--   2 · conta_qbo_simplificada_emitida (AÑADE): la factura simplificada de cada cobro, con lo que pinta su PDF.
--   3 · conta_banco_simplificada y _deshacer (AÑADEN): «Factura simplificada» en Pendientes (texto y nota), y deshacerlo
--       mientras no esté emitida. Solo hasta 400 € (art. 4.1.a del RD 1619/2012) y con el abono de la tarjeta en el banco.
--       conta_banco_simplificada_nota (AÑADE): cambiar la nota interna, también después de emitir.
--   4 · _conta_qbo_simplificadas y conta_qbo_simplificadas_del_mes (AÑADEN, solo leen): las simplificadas de un mes, con
--       su cobro (día, vía, importe), su texto, su nota y, si está emitida, su número, su fecha y su PDF.
--   5 · conta_qbo_simplificadas_emitir (AÑADE): emite de una vez todas las simplificadas por emitir del mes (todo o nada),
--       con la lista que ve la persona en pantalla y su confirmación. Numeración sin huecos ni repetidos: el contador de
--       siempre (customer_invoice_counter, un «insert … on conflict do update» por factura) con el cerrojo de la serie (dos
--       personas a la vez se esperan; la segunda ve el trabajo de la primera) y, antes de numerar, el contador tiene que ir
--       por la última emitida. Cada una con las piezas de siempre: conta_venta_guardar (705, 477 y la 430 de «Clientes
--       varios», la 43000504 en QBO), la cuota exacta y conta_venta_emitir. Sin Verifactu: si la empresa lo usara, para.
--   6 · conta_venta_emitir (CAMBIA, misma firma, con respaldo): una factura de una serie de simplificadas (doc_type
--       'simplified') no pide NIF, no pasa de 3.000 €, va al libro como F2 y sin destinatario. Las facturas resumen de los
--       cierres del día (series 'simplified' de los canales) no cambian: siguen por su camino.
--   7 · conta_factura_pago_anterior (AÑADE): lo pagado de una factura de Cegid antes de que Sumied tuviera el banco (desde
--       noviembre), comprobado a mano, con su nota.
--   8 · conta_qbo_relacion_del_mes (CAMBIA, misma firma, con respaldo): un cobro con decisión «simplificada» va en una
--       factura nueva del mes (serie S); la lista de facturas para QBO lleva cada simplificada, emitida o por emitir, con
--       su cobro (día, vía e importe) y su nota interna; cada suplido recibido, su asiento; y en los pagos a cuenta, lo
--       pagado antes suma lo comprobado a mano y, de una factura de antes de facturar con Sumied sin nada comprobado, no se
--       dice lo que le queda («Pagos anteriores al 01/11/2026: no están en Sumied»).
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido. Nada se emite solo: solo cuando una persona lo pide.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2230_r23n_facturas_simplificadas.down.sql

do $previa$ begin
  if to_regclass('public.conta_banco_decision_linea') is null then
    raise exception 'R23n · 2230: falta la tanda 2 del R23m (conta_banco_decision_linea): primero su real.';
  end if;
end $previa$;

-- 1 · La decisión «simplificada» -------------------------------------------------------------------------------------------------
alter table public.conta_banco_decision add column if not exists nota text check (nota is null or length(nota) <= 300);
comment on column public.conta_banco_decision.nota is
  'R23n · La nota interna de QBO sobre quién pagó (de una factura simplificada): no sale en la factura; sí en la lista de facturas para QBO.';
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_decision_check;
alter table public.conta_banco_decision add constraint conta_banco_decision_decision_check
  check (decision = any (array['paga_factura', 'facturar', 'no_es_cobro', 'suplido_recibido', 'simplificada']));
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_simplificada_check;
alter table public.conta_banco_decision add constraint conta_banco_decision_simplificada_check
  check (decision <> 'simplificada' or (cliente is null and factura is null and texto is not null and length(btrim(texto)) between 1 and 250));

-- 2 · La simplificada de cada cobro --------------------------------------------------------------------------------------------
-- Sin claves ajenas: no se bloquean las facturas al aplicarse (lo comprueba la función que la escribe).
create table if not exists public.conta_qbo_simplificada_emitida (
  company_id  uuid not null,
  account_id  uuid not null,
  clave       text not null check (clave ~ '^(mov|tpv):'),
  mes         text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  invoice_id  uuid not null unique,
  cent        bigint not null check (cent > 0),
  pdf_datos   jsonb not null,
  emitida_at  timestamptz not null default now(),
  emitida_por text,
  primary key (company_id, clave)
);
comment on table public.conta_qbo_simplificada_emitida is
  'R23n · La factura simplificada (serie S) de cada cobro del banco o con tarjeta de QBO, con lo que pinta su PDF (filas, forma de pago y cobro). Solo la escribe conta_qbo_simplificadas_emitir.';
alter table public.conta_qbo_simplificada_emitida enable row level security;
drop policy if exists conta_qbo_simplificada_emitida_leer on public.conta_qbo_simplificada_emitida;
create policy conta_qbo_simplificada_emitida_leer on public.conta_qbo_simplificada_emitida for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_qbo_simplificada_emitida from anon;
grant select on public.conta_qbo_simplificada_emitida to authenticated;
grant all on public.conta_qbo_simplificada_emitida to service_role;

-- La decisión de una simplificada ya emitida no cambia (su nota, sí).
create or replace function public._conta_qbo_simplificada_fija() returns trigger language plpgsql security definer set search_path = public as $fija$
begin
  if old.decision = 'simplificada'
     and exists (select 1 from public.conta_qbo_simplificada_emitida e where e.company_id = old.company_id and e.clave = old.clave)
     and (tg_op = 'DELETE' or new.decision is distinct from old.decision or new.texto is distinct from old.texto or new.concepto is distinct from old.concepto
          or new.cliente is distinct from old.cliente or new.factura is distinct from old.factura) then
    raise exception 'Ese cobro ya tiene su factura simplificada emitida: no se cambia (se corrige con su rectificativa). Su nota interna, sí.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $fija$;
revoke all on function public._conta_qbo_simplificada_fija() from public, anon, authenticated;
drop trigger if exists conta_banco_decision_simplificada_fija on public.conta_banco_decision;
create trigger conta_banco_decision_simplificada_fija before update or delete on public.conta_banco_decision
  for each row execute function public._conta_qbo_simplificada_fija();

-- 3 · Las simplificadas de un mes (solo lee) -------------------------------------------------------------------------------------
-- Cada decisión «simplificada» de un cobro del mes (del banco: el del mes; con tarjeta: el pagado ese mes), con su cobro y, si
-- está emitida, su factura.
create or replace function public._conta_qbo_simplificadas(p_company uuid, p_mes date)
returns table (clave text, fecha date, via text, cent bigint, abonado boolean, concepto text, texto text, nota text, quien text, at timestamptz,
               invoice_id uuid, numero text, fecha_factura date, base_cent bigint, iva_cent bigint, total_cent bigint, con_pdf boolean, pdf_datos jsonb)
language sql stable security definer set search_path = public as $lista$
  with c as (
    select 'mov:' || b.movement_id clave, b.fecha, 'Banco'::text via, round(b.importe * 100)::bigint cent, true abonado
      from public.conta_banco_cobro b
     where b.company_id = p_company and b.mes = p_mes and b.estado <> 'tarjeta' and b.via <> 'otra'
    union all
    select public._conta_qbo_clave_tpv(t.pagado_en, t.importe), (t.pagado_en at time zone 'Europe/Madrid')::date, 'Tarjeta', round(t.importe * 100)::bigint,
           t.movement_id is not null
      from public.conta_banco_cobro_tarjeta t
     where t.company_id = p_company and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes
       and (t.pagado_en at time zone 'Europe/Madrid')::date < (p_mes + interval '1 month')::date
  )
  select d.clave, c.fecha, c.via, c.cent, c.abonado, d.concepto, d.texto, d.nota, d.quien, d.at,
         e.invoice_id, ci.number_text, ci.issue_date, round(ci.base * 100)::bigint, round(ci.tax * 100)::bigint, round(ci.total * 100)::bigint,
         ci.pdf_path is not null, e.pdf_datos
    from public.conta_banco_decision d
    join c on c.clave = d.clave
    left join public.conta_qbo_simplificada_emitida e on e.company_id = d.company_id and e.clave = d.clave
    left join public.customer_invoice ci on ci.id = e.invoice_id
   where d.company_id = p_company and d.decision = 'simplificada'
   order by c.fecha, d.clave
$lista$;
revoke all on function public._conta_qbo_simplificadas(uuid, date) from public, anon, authenticated;

create or replace function public.conta_qbo_simplificadas_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $delmes$
declare v_cuenta uuid; v_lista jsonb; v_serie boolean;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('clave', s.clave, 'fecha', s.fecha, 'via', s.via, 'cent', s.cent, 'abonado', s.abonado, 'concepto', s.concepto,
           'texto', s.texto, 'nota', s.nota, 'quien', s.quien, 'at', s.at, 'invoice_id', s.invoice_id, 'numero', s.numero, 'fecha_factura', s.fecha_factura,
           'base_cent', s.base_cent, 'iva_cent', s.iva_cent, 'total_cent', s.total_cent, 'con_pdf', coalesce(s.con_pdf, false), 'pdf_datos', s.pdf_datos)
           order by s.fecha, s.clave), '[]'::jsonb)
    into v_lista from public._conta_qbo_simplificadas(p_company, (p_mes || '-01')::date) s;
  v_serie := exists (select 1 from public.invoice_series i where i.company_id = p_company and i.code = 'S' and i.is_active and i.doc_type = 'simplified'
                       and i.formato = '{año}/{serie}/{número}');
  return jsonb_build_object('mes', p_mes, 'serie', 'S', 'serie_lista', v_serie, 'simplificadas', v_lista,
    -- El número de la siguiente: el de la última emitida de la serie S en el año del mes, más uno.
    'siguiente', coalesce((select max(i.number) from public.customer_invoice i where i.company_id = p_company and i.series_code = 'S'
                             and i.fiscal_year = left(p_mes, 4)::int and i.status <> 'borrador'), 0) + 1,
    'ejercicio', left(p_mes, 4)::int,
    'por_emitir', (select count(*) from jsonb_array_elements(v_lista) x where x->>'invoice_id' is null and (x->>'abonado')::boolean),
    'cent_por_emitir', (select coalesce(sum((x->>'cent')::bigint), 0) from jsonb_array_elements(v_lista) x where x->>'invoice_id' is null and (x->>'abonado')::boolean));
end $delmes$;
comment on function public.conta_qbo_simplificadas_del_mes(uuid, text) is
  'R23n · Las facturas simplificadas (serie S) de un mes de QBO: cada cobro con su día, vía e importe, el texto de su línea, la nota interna de QBO y, si está emitida, su número, su fecha y lo que pinta su PDF. Y si la serie S está lista. Solo lee.';
revoke all on function public.conta_qbo_simplificadas_del_mes(uuid, text) from public, anon;
grant execute on function public.conta_qbo_simplificadas_del_mes(uuid, text) to authenticated;

-- 4 · «Factura simplificada» en Pendientes ---------------------------------------------------------------------------------------
-- El cobro: su importe, si está abonado (con tarjeta, si el banco ya lo abonó) y su mes.
create or replace function public._conta_qbo_cobro_de(p_company uuid, p_clave text)
returns table (cent bigint, abonado boolean, fecha date) language sql stable security definer set search_path = public as $cobro$
  select round(b.importe * 100)::bigint, true, b.fecha from public.conta_banco_cobro b
   where b.company_id = p_company and p_clave like 'mov:%' and 'mov:' || b.movement_id = p_clave and b.estado <> 'tarjeta'
  union all
  select round(t.importe * 100)::bigint, t.movement_id is not null, (t.pagado_en at time zone 'Europe/Madrid')::date from public.conta_banco_cobro_tarjeta t
   where t.company_id = p_company and p_clave like 'tpv:%' and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = p_clave
  limit 1
$cobro$;
revoke all on function public._conta_qbo_cobro_de(uuid, text) from public, anon, authenticated;

create or replace function public.conta_banco_simplificada(p_company uuid, p_clave text, p_texto text, p_nota text default null, p_concepto text default null)
returns jsonb language plpgsql security definer set search_path = public as $simplificada$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  v_k text := nullif(trim(coalesce(p_clave, '')), '');
  v_t text := nullif(regexp_replace(trim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
  v_n text := nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), '');
  v_c text := nullif(upper(trim(coalesce(p_concepto, ''))), '');
  v_cobro record; v_linea record; v_antes jsonb;
begin
  if v_k is null or v_k !~ '^(mov|tpv):' then raise exception 'Una factura simplificada es de un cobro del banco o con tarjeta.' using errcode = '22023'; end if;
  if v_t is null then raise exception 'Escribe qué se cobró: es lo que sale en la línea de la factura.' using errcode = '22023'; end if;
  if length(v_t) > 250 then raise exception 'El texto de la línea es demasiado largo: como mucho 250 letras.' using errcode = '22023'; end if;
  if length(coalesce(v_n, '')) > 300 then raise exception 'La nota es demasiado larga: como mucho 300 letras.' using errcode = '22023'; end if;
  if v_c is not null and v_c !~ '^[0-9A-Z]{1,5}$' then raise exception 'El concepto de Cegid es un código de hasta 5 letras o cifras.' using errcode = '22023'; end if;
  select * into v_cobro from public._conta_qbo_cobro_de(p_company, v_k);
  if v_cobro.cent is null then raise exception 'Ese cobro no es de esta empresa.' using errcode = 'P0002'; end if;
  if not v_cobro.abonado then
    raise exception 'Ese pago con tarjeta aún no ha entrado en el banco: la factura simplificada se hace cuando llegue el abono.' using errcode = '23514';
  end if;
  if v_cobro.cent > 40000 then
    raise exception 'Una factura simplificada no pasa de 400 € con el IVA (art. 4.1.a del RD 1619/2012): este cobro es de % €. Hazla con su cliente.',
      public._conta_qbo_eur(v_cobro.cent) using errcode = '23514';
  end if;
  if exists (select 1 from public.conta_qbo_simplificada_emitida e where e.company_id = p_company and e.clave = v_k) then
    raise exception 'Ese cobro ya tiene su factura simplificada emitida: no se cambia. Su nota interna se cambia en «Emitir las facturas».' using errcode = '55000';
  end if;
  select i.cliente, i.serie into v_linea from public.conta_cegid_incidencia i
   where i.company_id = p_company and (i.origen_clave = v_k or i.gc_cobro_id = v_k) and i.estado in ('mandando', 'mandada', 'facturada') limit 1;
  if found then
    raise exception 'Este cobro ya está en la factura del cliente % (serie %): no puede ir también en una simplificada.', v_linea.cliente, v_linea.serie using errcode = '55000';
  end if;
  select to_jsonb(d) - 'company_id' - 'account_id' - 'clave' into v_antes from public.conta_banco_decision d where d.company_id = p_company and d.clave = v_k;
  -- Si era un suplido recibido, su asiento propuesto se va con él (validado, para).
  perform public._conta_qbo_suplido_asiento_quitar(nullif(v_antes->>'asiento_id', '')::uuid);
  delete from public.conta_banco_decision_linea where company_id = p_company and clave = v_k;
  delete from public.conta_banco_decision_parte where company_id = p_company and clave = v_k;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes, cuenta_id, titular, asiento_id, nota)
  values (p_company, v_cuenta, v_k, 'simplificada', v_c, null, v_t, null, public.conta_nombre_actor(), v_antes - 'asiento_id', null, null, null, v_n)
  on conflict (company_id, clave) do update set decision = excluded.decision, concepto = excluded.concepto, cliente = null, texto = excluded.texto, factura = null,
    quien = excluded.quien, at = now(), antes = excluded.antes, cuenta_id = null, titular = null, asiento_id = null, nota = excluded.nota;
  update public.conta_factura_pendiente set resuelto_por = public.conta_nombre_actor(), resuelto_por_id = auth.uid(), resuelto_at = now(),
         resuelto_mes = greatest(mes, date_trunc('month', now() at time zone 'Europe/Madrid')::date)
   where company_id = p_company and clave = v_k and deshecho_at is null and resuelto_at is null;
  return jsonb_build_object('frase', format('Apuntado: %s € en una factura simplificada (serie S, sin destinatario), «%s». Se emite en «Emitir las facturas».',
    public._conta_qbo_eur(v_cobro.cent), v_t));
end $simplificada$;
comment on function public.conta_banco_simplificada(uuid, text, text, text, text) is
  'R23n · «Factura simplificada» de un cobro del banco o con tarjeta (abonado, de hasta 400 €) que aún no está en ninguna línea: el texto de su línea y la nota interna sobre quién pagó (no sale en la factura). Sale de Pendientes. Solo quien puede en la gestoría.';
revoke all on function public.conta_banco_simplificada(uuid, text, text, text, text) from public, anon;
grant execute on function public.conta_banco_simplificada(uuid, text, text, text, text) to authenticated;

create or replace function public.conta_banco_simplificada_deshacer(p_company uuid, p_clave text)
returns jsonb language plpgsql security definer set search_path = public as $deshacer$
declare v_d public.conta_banco_decision;
begin
  perform public._conta_gestoria_puede(p_company);
  select * into v_d from public.conta_banco_decision where company_id = p_company and clave = p_clave and decision = 'simplificada' for update;
  if v_d.clave is null then raise exception 'Ese cobro no está apuntado para una factura simplificada.' using errcode = 'P0002'; end if;
  delete from public.conta_banco_decision where company_id = p_company and clave = p_clave;
  return jsonb_build_object('frase', 'Deshecho: ya no va en una factura simplificada. El cobro vuelve a estar por decidir.');
end $deshacer$;
comment on function public.conta_banco_simplificada_deshacer(uuid, text) is
  'R23n · Deshace «Factura simplificada» mientras no esté emitida (emitida, para). Solo quien puede en la gestoría.';
revoke all on function public.conta_banco_simplificada_deshacer(uuid, text) from public, anon;
grant execute on function public.conta_banco_simplificada_deshacer(uuid, text) to authenticated;

create or replace function public.conta_banco_simplificada_nota(p_company uuid, p_clave text, p_nota text)
returns jsonb language plpgsql security definer set search_path = public as $nota$
declare v_n text := nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), '');
begin
  perform public._conta_gestoria_puede(p_company);
  if length(coalesce(v_n, '')) > 300 then raise exception 'La nota es demasiado larga: como mucho 300 letras.' using errcode = '22023'; end if;
  update public.conta_banco_decision set nota = v_n, quien = public.conta_nombre_actor(), at = now()
   where company_id = p_company and clave = p_clave and decision = 'simplificada';
  if not found then raise exception 'Ese cobro no está apuntado para una factura simplificada.' using errcode = 'P0002'; end if;
  return jsonb_build_object('frase', case when v_n is null then 'Nota quitada.' else 'Nota guardada. No sale en la factura.' end);
end $nota$;
comment on function public.conta_banco_simplificada_nota(uuid, text, text) is
  'R23n · Cambia la nota interna de una factura simplificada (quién pagó), también ya emitida: no sale en la factura. Solo quien puede en la gestoría.';
revoke all on function public.conta_banco_simplificada_nota(uuid, text, text) from public, anon;
grant execute on function public.conta_banco_simplificada_nota(uuid, text, text) to authenticated;

-- 5 · Emitir las simplificadas del mes, de una vez -------------------------------------------------------------------------------
-- El cliente de Contactos de «Clientes varios»: el de la única 430 con ese nombre (en QBO, la 43000504). Solo para su 430.
create or replace function public._conta_qbo_clientes_varios(p_company uuid)
returns uuid language plpgsql stable security definer set search_path = public as $varios$
declare v_ids uuid[];
begin
  select array_agg(distinct k.entity_id::uuid) into v_ids
    from public.company_account a join public.company_account_link k on k.company_account_id = a.id and k.company_id = a.company_id
   where a.company_id = p_company and a.code like '430%' and upper(btrim(a.name)) = 'CLIENTES VARIOS' and k.entity = 'customer' and k.role = 'principal';
  if coalesce(array_length(v_ids, 1), 0) <> 1 then
    raise exception 'No encuentro una sola 430 «Clientes varios» con su cliente en Contactos (hay %): la simplificada va a esa 430.', coalesce(array_length(v_ids, 1), 0) using errcode = '23514';
  end if;
  return v_ids[1];
end $varios$;
revoke all on function public._conta_qbo_clientes_varios(uuid) from public, anon, authenticated;

create or replace function public.conta_qbo_simplificadas_emitir(p_company uuid, p_mes text, p_claves jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $emitir$
declare
  v_cuenta uuid; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()); v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_anio int; v_pedidas text[]; v_quedan text[]; v_cont int; v_max int; v_party uuid; s record; v_aj jsonb; v_705 uuid; v_tipo uuid;
  v_base bigint; v_iva bigint; v_g jsonb; v_id uuid; v_total numeric; v_k jsonb; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_cent bigint := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;
  if not exists (select 1 from public.invoice_series i where i.company_id = p_company and i.code = 'S' and i.is_active and i.doc_type = 'simplified'
                   and i.formato = '{año}/{serie}/{número}') then
    raise exception 'La serie S de simplificadas no está lista en Sumied.' using errcode = '23514';
  end if;
  -- El cerrojo de la serie (el mismo que el de la numeración de QBO): dos personas a la vez se esperan.
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_numerar:' || p_company::text || ':S:' || v_anio, 0));
  -- Lo pedido es exactamente lo que queda por emitir del mes (lo que vio la persona al confirmar).
  if jsonb_typeof(p_claves) <> 'array' or jsonb_array_length(p_claves) = 0 then raise exception 'No hay ninguna factura simplificada que emitir.' using errcode = '22023'; end if;
  select array_agg(x order by x) into v_pedidas from (select distinct jsonb_array_elements_text(p_claves) x) y;
  select array_agg(q.clave order by q.clave) into v_quedan from public._conta_qbo_simplificadas(p_company, (p_mes || '-01')::date) q where q.invoice_id is null and q.abonado;
  if v_quedan is null or v_pedidas <> v_quedan or jsonb_array_length(p_claves) <> array_length(v_pedidas, 1) then
    raise exception 'Las simplificadas por emitir de % han cambiado desde que se abrió la pantalla: vuelve a abrirla y confírmalo otra vez. No se emite nada.', p_mes using errcode = '23514';
  end if;
  -- La numeración: el contador tiene que ir por la última emitida de la serie (sin huecos).
  select c.last_number into v_cont from public.customer_invoice_counter c where c.company_id = p_company and c.series_code = 'S' and c.fiscal_year = v_anio;
  select max(i.number) into v_max from public.customer_invoice i where i.company_id = p_company and i.series_code = 'S' and i.fiscal_year = v_anio and i.status <> 'borrador';
  if coalesce(v_cont, 0) <> coalesce(v_max, 0) then
    raise exception 'El contador de la serie S va por el % y la última emitida es la %/S/%: quedaría un hueco en la numeración. No se emite nada.',
      coalesce(v_cont, 0), v_anio, coalesce(v_max, 0) using errcode = '23514', hint = 'hueco';
  end if;
  v_party := public._conta_qbo_clientes_varios(p_company);
  -- Cada una, comprobada antes de escribir nada.
  for s in select * from public._conta_qbo_simplificadas(p_company, (p_mes || '-01')::date) q where q.invoice_id is null and q.abonado order by q.fecha, q.clave loop
    if s.cent > 40000 then raise exception 'La simplificada del cobro del % pasa de 400 €: no se emite nada.', to_char(s.fecha, 'DD/MM') using errcode = '23514'; end if;
    if exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and (i.origen_clave = s.clave or i.gc_cobro_id = s.clave)
                 and i.estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'El cobro del % (% €) ya está en una factura con cliente: no se emite nada.', to_char(s.fecha, 'DD/MM'), public._conta_qbo_eur(s.cent) using errcode = '23514';
    end if;
  end loop;

  v_aj := public._conta_cobro_ajustes(p_company);
  v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  if v_tipo is null then raise exception 'No encuentro el IVA general al 21 %%.' using errcode = '23514'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_cuenta, p_company, public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_iva', 'IVA repercutido 21 %', v_quien), 'tax_rate', v_tipo::text, 'repercutido', 'manual')
  on conflict (company_id, entity, entity_id, role) do nothing;

  -- Emitir, en el orden de los cobros: el IVA, dentro del importe cobrado (21 %).
  for s in select * from public._conta_qbo_simplificadas(p_company, (p_mes || '-01')::date) q where q.invoice_id is null and q.abonado order by q.fecha, q.clave loop
    v_base := round(s.cent / 1.21); v_iva := s.cent - v_base;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', 'S'),
      jsonb_build_array(jsonb_build_object('concepto', s.texto, 'cantidad', 1, 'precio', v_base / 100.0, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705)), v_quien);
    v_id := (v_g->>'id')::uuid;
    -- Sin destinatario: la factura no lleva los datos de «Clientes varios» (solo su 430).
    update public.customer_invoice set customer = '{}'::jsonb where id = v_id and status = 'borrador';
    v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('ivaCent', v_iva))), (v_g->>'total')::numeric);
    if round(v_total * 100) <> s.cent then
      raise exception 'La simplificada del cobro del % saldría por % € y se cobraron % €: no se emite nada.', to_char(s.fecha, 'DD/MM'),
        public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(s.cent) using errcode = '23514';
    end if;
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if round((v_e->>'total')::numeric * 100) <> s.cent then
      raise exception 'La simplificada del cobro del % ha salido por % €: no se emite nada.', to_char(s.fecha, 'DD/MM'), v_e->>'total' using errcode = '23514';
    end if;
    select number_text into v_numero from public.customer_invoice where id = v_id;
    insert into public.conta_qbo_simplificada_emitida (company_id, account_id, clave, mes, invoice_id, cent, pdf_datos, emitida_por)
    values (p_company, v_cuenta, s.clave, p_mes, v_id, s.cent, jsonb_build_object(
      'simplificada', true,
      'filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', s.texto, 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', v_base, 'importeCent', v_base)),
      'pago', jsonb_build_object('forma', case when s.via = 'Tarjeta' then 'Tarjeta' else 'Transferencia bancaria' end, 'detalle', null),
      'pagado', jsonb_build_object('fecha', s.fecha, 'cent', s.cent)), v_quien);
    v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('clave', s.clave, 'factura', v_id, 'numero', v_numero, 'fecha', v_hoy, 'total_cent', s.cent));
    v_cent := v_cent + s.cent;
  end loop;
  return jsonb_build_object('emitidas', v_hechas, 'n', jsonb_array_length(v_hechas),
    'frase', format('Emitidas %s %s de %s: %s, %s €.', jsonb_array_length(v_hechas),
      case when jsonb_array_length(v_hechas) = 1 then 'factura simplificada' else 'facturas simplificadas' end, p_mes,
      case when jsonb_array_length(v_hechas) = 1 then 'la ' || (v_hechas->0->>'numero') else 'de la ' || (v_hechas->0->>'numero') || ' a la ' || (v_hechas->-1->>'numero') end,
      public._conta_qbo_eur(v_cent)));
end $emitir$;
comment on function public.conta_qbo_simplificadas_emitir(uuid, text, jsonb, text) is
  'R23n · Emite de una vez (todo o nada) las facturas simplificadas por emitir de un mes de QBO, en la serie S, sin destinatario: la lista pedida tiene que ser la que queda por emitir. Numeración sin huecos, con el cerrojo de la serie. A la 430 de «Clientes varios». No manda nada a nadie ni a Hacienda. Solo un administrador o un encargado.';
revoke all on function public.conta_qbo_simplificadas_emitir(uuid, text, jsonb, text) from public, anon;
grant execute on function public.conta_qbo_simplificadas_emitir(uuid, text, jsonb, text) to authenticated;

-- 6 · Emitir una factura de venta: la simplificada (F2) -------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_venta_emitir(uuid,text)', '20261130T2230_r23n_facturas_simplificadas');
CREATE OR REPLACE FUNCTION public.conta_venta_emitir(p_id uuid, p_quien_nombre text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_f public.customer_invoice; v_orig public.customer_invoice; v_c jsonb; v_anio int; v_num int; v_texto text; v_serie text; v_digitos int := 4;
  v_empieza int; v_por_anio boolean; v_cta430 text; v_r jsonb; v_lineas jsonb := '[]'::jsonb; v_x jsonb; v_cta text; v_cta477 text; v_cta473 text; v_entry uuid; v_val jsonb;
  v_nombre text; v_signo numeric; v_prev text; v_hash text; v_emisor text; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_tipo_libro text; v_nif text; v_esta jsonb; v_cierre boolean; v_formato text;
  v_falta text; v_trato text;
  v_sup numeric := 0; v_s record;
  v_simpl boolean := false;
begin
  select * into v_f from public.customer_invoice where id = p_id for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if v_f.status <> 'borrador' then raise exception 'La factura % ya está emitida.', v_f.number_text using errcode = '23514'; end if;
  -- V01 entrega 2: una factura resumen de un cierre no lleva cliente; se emite
  -- al validar su cierre, y aquí solo llega su rectificativa.
  v_cierre := v_f.origin = 'cierre_dia';
  if v_cierre and v_f.doc_type <> 'rectificativa' then
    raise exception 'Una factura resumen se emite al validar su cierre, en Ventas › Cierres del día.' using errcode = '23514';
  end if;
  -- R23n · Una factura simplificada (F2): la de una serie de simplificadas de la empresa (invoice_series.doc_type
  -- 'simplified'), que no sea la de un cierre del día. Sin destinatario: no pide NIF (RD 1619/2012, art. 7). Lleva su
  -- cliente de Contactos solo para su 430 (en QBO, «Clientes varios»).
  v_simpl := not v_cierre and v_f.doc_type = 'factura'
             and exists (select 1 from public.invoice_series s where s.company_id = v_f.company_id and s.code = v_f.series_code and s.is_active and s.doc_type = 'simplified');
  v_nombre := v_f.customer->>'nombre';
  v_nif := v_f.customer->>'nif';
  if not v_cierre then
    if v_f.party_id is null then raise exception 'Falta el cliente: elige uno de Contactos o dalo de alta.' using errcode = '23514'; end if;
    if coalesce(btrim(v_nif), '') = '' and not v_simpl then
      raise exception 'Falta el NIF de %: una factura lo lleva. Ponlo en su ficha de Contactos.', coalesce(v_nombre, 'el cliente') using errcode = '23514';
    end if;
  end if;

  if v_f.doc_type = 'rectificativa' then
    select * into v_orig from public.customer_invoice where id = v_f.corrects_id;
    if v_orig.status <> 'emitida' then raise exception 'La factura que se corrige (%) no está emitida o ya está anulada.', v_orig.number_text using errcode = '23514'; end if;
    if coalesce(btrim(v_f.correction_reason), '') = '' then raise exception 'Falta el motivo de la corrección: va en la factura.' using errcode = '23514'; end if;
    v_c := public._conta_venta_diferencia(p_id);
    if v_f.correction_kind = 'importes' and (v_c->>'total')::numeric = 0 and (v_c->>'base')::numeric = 0 then
      raise exception 'Las líneas son iguales que las de %: no hay nada que corregir.', v_orig.number_text using errcode = '23514';
    end if;
  else
    if not exists (select 1 from public.customer_invoice_line where invoice_id = p_id) then raise exception 'La factura no tiene líneas.' using errcode = '23514'; end if;
    v_c := public._conta_venta_cifras(p_id);
    if (v_c->>'total')::numeric <= 0 then raise exception 'El total de la factura es %: una factura va en positivo (para restar, «Corregir» la que toca).', v_c->>'total' using errcode = '23514'; end if;
    -- R23n · Una simplificada no pasa de 3.000 € (art. 4.1 del RD 1619/2012, el tope más alto).
    if v_simpl and (v_c->>'total')::numeric > 3000 then
      raise exception 'Una factura simplificada no pasa de 3.000 €: esta es de % €. Hazla con su cliente.', v_c->>'total' using errcode = '23514';
    end if;
  end if;
  -- R23d · Los suplidos de la factura (customer_invoice_suplido): sin IVA y fuera de la base; suman al total y a la 430, y
  -- cada uno va al haber de su 521. No pasan por el libro de IVA. Una rectificativa aún no los lleva.
  select coalesce(sum(amount), 0) into v_sup from public.customer_invoice_suplido where invoice_id = p_id;
  if v_sup <> 0 then
    if v_f.doc_type = 'rectificativa' then raise exception 'Una rectificativa aún no lleva suplidos.' using errcode = '23514'; end if;
    v_c := jsonb_set(v_c, '{total}', to_jsonb((v_c->>'total')::numeric + v_sup));
  end if;

  -- V03 E2 · Una línea sin IVA necesita su porqué, con Verifactu encendido o
  -- no: la ley pide en la factura la causa de la exención o de la no sujeción
  -- (RD 1619/2012, art. 6.1.j), y el libro y el 303 la necesitan. La regla y
  -- sus frases son las de la comprobación de Verifactu (tablero 27). Antes del
  -- número: si falta, la factura sigue en borrador y no gasta ninguno. La
  -- rectificativa hereda el porqué de la que corrige.
  if v_f.doc_type = 'rectificativa' and not exists (select 1 from public.verifactu_operacion where invoice_id = p_id) then
    insert into public.verifactu_operacion (invoice_id, account_id, company_id, calificacion, exenta, clave_regimen, updated_by_name)
    select p_id, o.account_id, o.company_id, o.calificacion, o.exenta, o.clave_regimen, v_quien
      from public.verifactu_operacion o where o.invoice_id = v_f.corrects_id and o.account_id = v_f.account_id;
  end if;
  select x->>'frase' into v_falta from jsonb_array_elements(public._verifactu_desglose(p_id)->'faltas') x
   where x->>'campo' = 'tipo_venta' limit 1;
  if v_falta is not null then
    raise exception '%', v_falta using errcode = '23514', hint = 'tipo_venta';
  end if;

  -- El número: su serie (la de la empresa en Numeración, si la tiene: sus
  -- cifras, por dónde empieza y si vuelve a 1 cada año; si no, 4 cifras, desde
  -- el 1 y por año) y el año de la fecha.
  v_serie := v_f.series_code;
  select digits, starts_at, reset_yearly, formato into v_digitos, v_empieza, v_por_anio, v_formato
    from public.invoice_series where company_id = v_f.company_id and code = v_serie and is_active;
  v_digitos := coalesce(v_digitos, 4); v_empieza := coalesce(v_empieza, 1); v_por_anio := coalesce(v_por_anio, true);
  v_anio := extract(year from v_f.issue_date)::int;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_f.company_id, v_f.account_id, v_serie, case when v_por_anio then v_anio else 0 end, v_empieza)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into v_num;
  v_texto := v_serie || '-' || case when v_por_anio then v_anio || '/' else '' end || lpad(v_num::text, v_digitos, '0');
  -- G05 (1007): la serie con su formato, el de la gestoría («{año}/{serie}/{número}» en QBO: 2026/1/141).
  if v_formato is not null then v_texto := public._conta_numero_con_formato(v_formato, v_anio, v_serie, v_num); end if;

  -- La 430 del cliente: la suya, o una nueva de la 4300 con su nombre. La de
  -- una factura resumen, la del canal: la que cobra en el asiento de su cierre.
  if v_cierre then
    select a.code into v_cta430 from public.journal_line l join public.company_account a on a.id = l.company_account_id
     where l.entry_id = v_orig.entry_id and a.code like '43%' and l.debit > 0 order by l.debit desc, l.position limit 1;
    if v_cta430 is null then raise exception 'No encuentro la 430 del canal en el asiento de la %.', v_orig.number_text using errcode = '23514'; end if;
  end if;
  if v_cta430 is null then
  select a.code into v_cta430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_f.company_id and k.entity = 'customer' and k.entity_id = v_f.party_id::text and k.role = 'principal' limit 1;
  if v_cta430 is null then
    v_r := public.company_account_add(v_f.company_id, '4300', 'Clientes · ' || coalesce(v_nombre, 'cliente'), null, 'customer', v_f.party_id::text, v_quien, 'manual');
    v_cta430 := v_r->>'code';
  end if;
  end if;

  -- El asiento: 430 por el total; 70x por cuenta; 477 por tipo (con su libro);
  -- el recargo a la misma 477, sin libro; la retención a la 473. Una
  -- rectificativa en negativo pone cada importe en el otro lado.
  v_signo := case when (v_c->>'total')::numeric < 0 then -1 else 1 end;
  if (v_c->>'total')::numeric <> 0 then
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta430, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Factura ' || v_texto,
      'debe', case when v_signo > 0 then (v_c->>'total')::numeric else 0 end, 'haber', case when v_signo < 0 then -(v_c->>'total')::numeric else 0 end));
  end if;
  -- V03 E2: la 70x por cuenta Y, dentro de ella, la parte sin IVA aparte: esa
  -- parte es la base de su tipo exento y lleva en su apunte el tipo, la base y
  -- el libro (no hay 477 a cero). Por cuenta suma lo mismo que v_c->'cuentas'
  -- (las mismas líneas: las suyas y, en una rectificativa, menos las de la que
  -- corrige; «datos» no cambia importes y «anular» deja las nuevas a cero).
  for v_x in
    with d as (
      select l.revenue_account_id as c, case when t.treatment = 'exempt' then l.tax_rate_id end as k, l.amount as b
        from public.customer_invoice_line l join public.tax_rate t on t.id = l.tax_rate_id
       where l.invoice_id = p_id and coalesce(v_f.correction_kind, '') not in ('anular', 'datos')
      union all
      select l.revenue_account_id, case when t.treatment = 'exempt' then l.tax_rate_id end, -l.amount
        from public.customer_invoice_line l join public.tax_rate t on t.id = l.tax_rate_id
       where v_f.doc_type = 'rectificativa' and coalesce(v_f.correction_kind, '') <> 'datos' and l.invoice_id = v_f.corrects_id)
    select jsonb_build_object('cuenta_id', c, 'tipo_id', k, 'base', sum(b)) from d group by c, k having sum(b) <> 0 order by c, k nulls first
  loop
    select code into v_cta from public.company_account where id = (v_x->>'cuenta_id')::uuid;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Factura ' || v_texto,
      'haber', greatest((v_x->>'base')::numeric, 0), 'debe', greatest(-(v_x->>'base')::numeric, 0))
      || case when v_x->>'tipo_id' is not null
              then jsonb_build_object('iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1))
              else '{}'::jsonb end);
  end loop;
  -- R23d · Cada suplido, al haber de su 521.
  for v_s in select s.concept, s.amount, a.code from public.customer_invoice_suplido s join public.company_account a on a.id = s.company_account_id
              where s.invoice_id = p_id order by s.position loop
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_s.code, 'tercero_id', v_f.party_id, 'documento', v_texto,
      'concepto', 'Suplidos factura ' || v_texto || ' · ' || v_s.concept, 'haber', v_s.amount, 'debe', 0));
  end loop;
  for v_x in select * from jsonb_array_elements(v_c->'tipos') loop
    -- V03 E2: el tipo exento no lleva 477 (va en su 70x, arriba).
    select treatment into v_trato from public.tax_rate where id = (v_x->>'tipo_id')::uuid;
    continue when v_trato = 'exempt';
    select a.code into v_cta477 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.company_id = v_f.company_id and k.entity = 'tax_rate' and k.entity_id = v_x->>'tipo_id' and k.role = 'repercutido' limit 1;
    if v_cta477 is null then
      select code into v_cta477 from public.company_account where company_id = v_f.company_id and code like '477%' and code <> '47700000'
         and (name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || ' %%' or name ilike '%' || to_char((v_x->>'pct')::numeric, 'FM990') || '%') order by code limit 1;
    end if;
    if v_cta477 is null then raise exception 'Falta en tu plan la 477 del IVA repercutido al % %%.', to_char((v_x->>'pct')::numeric, 'FM990D##') using errcode = '23514'; end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'IVA factura ' || v_texto,
      'haber', greatest((v_x->>'iva')::numeric, 0), 'debe', greatest(-(v_x->>'iva')::numeric, 0),
      'iva', jsonb_build_object('tipo_id', v_x->>'tipo_id', 'base', abs((v_x->>'base')::numeric), 'libro', 'issued', 'facturas', 1)));
    if (v_x->>'rec')::numeric <> 0 then
      v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta477, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Recargo de equivalencia factura ' || v_texto,
        'haber', greatest((v_x->>'rec')::numeric, 0), 'debe', greatest(-(v_x->>'rec')::numeric, 0)));
    end if;
  end loop;
  if (v_c->>'retencion')::numeric <> 0 then
    -- La retención que te hace el cliente es un pago a cuenta TUYO: 473. El
    -- enlace «retención → cuenta» de la empresa es el de las compras (4751, la
    -- que tú ingresas por otros), y aquí no vale.
    select code into v_cta473 from public.company_account where company_id = v_f.company_id and coalesce(template_code, code) like '473%' order by code limit 1;
    if v_cta473 is null then
      v_r := public.company_account_add(v_f.company_id, '4730', 'Retenciones que te hacen tus clientes', null, null, null, v_quien, 'manual');
      v_cta473 := v_r->>'code';
    end if;
    v_lineas := v_lineas || jsonb_build_array(jsonb_build_object('cuenta', v_cta473, 'tercero_id', v_f.party_id, 'documento', v_texto, 'concepto', 'Retención factura ' || v_texto,
      'debe', greatest((v_c->>'retencion')::numeric, 0), 'haber', greatest(-(v_c->>'retencion')::numeric, 0)));
  end if;

  -- Cada apunte, con el local de la factura o «común» (la analítica por local lo pide al validar).
  select coalesce(jsonb_agg(x || case when v_f.location_id is not null then jsonb_build_object('local_id', v_f.location_id) else jsonb_build_object('comun', true) end order by i), '[]'::jsonb)
    into v_lineas from jsonb_array_elements(v_lineas) with ordinality as t(x, i);
  if jsonb_array_length(v_lineas) > 0 then
    v_r := public._journal_entry_proponer(v_f.company_id,
      jsonb_build_object('series', 1, 'fecha', v_f.issue_date, 'source_type', 'customer_invoice', 'source_id', p_id,
        'concepto', case when v_simpl then 'Factura simplificada ' || v_texto else 'Factura ' || v_texto || ' · ' || coalesce(v_nombre, '') end, 'party_id', v_f.party_id, 'documento', v_texto, 'fecha_documento', v_f.issue_date,
        'confianza', 'seguro', 'porque', 'Factura de venta emitida en Sumied.'),
      v_lineas, null, v_quien, auth.uid());
    v_entry := (v_r->>'id')::uuid;
    v_val := public.journal_entry_validar(v_entry, v_quien);
    -- Lo que el libro no sabe de una factura de venta: el tipo, la que corrige,
    -- el recargo y la retención (la primera anotación lleva la retención entera).
    -- La rectificativa de una resumen (simplificadas) es R5.
    -- R23n · La simplificada es F2, sin destinatario en el libro.
    v_tipo_libro := case when v_f.doc_type = 'rectificativa' then case when v_cierre then 'R5' else 'R4' end when v_simpl then 'F2' else 'F1' end;
    update public.vat_book_entry v set invoice_type = v_tipo_libro,
           corrects_ref = case when v_f.doc_type = 'rectificativa' then v_orig.number_text end,
           counterpart_name = case when v_simpl then null else coalesce(v_nombre, v.counterpart_name) end,
           counterpart_tax_id = case when v_simpl then null else v.counterpart_tax_id end,
           counterpart_id_type = case when v_simpl then null else v.counterpart_id_type end,
           counterpart_country = case when v_simpl then null else v.counterpart_country end,
           surcharge_amount = (select nullif((t->>'rec')::numeric, 0) from jsonb_array_elements(v_c->'tipos') t
                                where t->>'tipo_id' = (select jl.tax_rate_id::text from public.journal_line jl where jl.id = v.line_id)),
           updated_at = now()
     where v.entry_id = v_entry;
    if (v_c->>'retencion')::numeric <> 0 then
      update public.vat_book_entry set withholding_rate = (v_c->>'retencion_pct')::numeric, withholding_amount = (v_c->>'retencion')::numeric
       where id = (select id from public.vat_book_entry where entry_id = v_entry order by created_at, id limit 1);
    end if;
  end if;

  -- La huella encadenada con la emitida anterior de la empresa (para Verifactu).
  select hash into v_prev from public.customer_invoice where company_id = v_f.company_id and status <> 'borrador' and hash is not null order by issued_at desc, id desc limit 1;
  select tax_id into v_emisor from public.company where id = v_f.company_id;
  v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, v_texto, v_f.issue_date::text, (v_c->>'total')::numeric::text, coalesce(v_prev, '')), 'UTF8')), 'hex');

  update public.customer_invoice set status = 'emitida', fiscal_year = v_anio, number = v_num, number_text = v_texto,
         base = (v_c->>'base')::numeric, tax = (v_c->>'iva')::numeric, surcharge_amount = (v_c->>'recargo')::numeric,
         withholding_amount = (v_c->>'retencion')::numeric, total = (v_c->>'total')::numeric, suplidos = nullif(v_sup, 0),
         due_date = coalesce(v_f.due_date, v_f.issue_date), entry_id = v_entry, prev_hash = v_prev, hash = v_hash,
         issued_at = now(), issued_by_name = v_quien
   where id = p_id;

  perform public._conta_venta_evento(p_id, 'emitida',
    'Emitida con el nº ' || v_texto || coalesce(' y su asiento nº ' || (v_val->>'numero'), ' (sin asiento: no cambia importes)') || '.',
    jsonb_build_object('asiento', v_entry, 'numero_asiento', v_val->'numero'), v_quien);
  if v_f.doc_type = 'rectificativa' then
    perform public._conta_venta_evento(v_f.corrects_id, 'corregida',
      'Corregida con la ' || v_texto || ' (' || case v_f.correction_kind when 'anular' then 'anulada entera' when 'datos' then 'datos del cliente' else 'importes o líneas' end || '): ' || v_f.correction_reason || '.',
      jsonb_build_object('rectificativa', p_id), v_quien);
    if v_f.correction_kind = 'anular' then
      update public.customer_invoice set status = 'anulada' where id = v_f.corrects_id;
    end if;
  end if;

  select jsonb_build_object('id', p_id, 'numero', v_texto, 'total', (v_c->>'total')::numeric, 'asiento', v_entry, 'numero_asiento', v_val->'numero') into v_esta;
  return v_esta;
end $function$;


-- 7 · Lo pagado de una factura antes de que Sumied tuviera el banco (Julio, 30/11) -------------------------------------------------
-- Lo comprobado a mano (en el extracto del banco o en ERP10) de una factura de antes del primer mes del banco en Sumied: cuánto
-- y cuándo (0 € con su nota: «sin pago anterior localizado»). Sin esto, la lista no dice lo que le queda a esa factura.
create table if not exists public.conta_factura_pago_anterior (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null,
  account_id  uuid not null,
  ejercicio   int not null,
  factura     text not null check (factura ~ '^[0-9A-Z]{1,5}/\d{1,9}$'),
  fecha       date,
  cent        bigint not null check (cent >= 0),
  nota        text not null check (length(btrim(nota)) between 1 and 300),
  quien       text,
  at          timestamptz not null default now()
);
create index if not exists conta_factura_pago_anterior_factura on public.conta_factura_pago_anterior (company_id, ejercicio, factura);
comment on table public.conta_factura_pago_anterior is
  'R23n · Lo pagado de una factura de Cegid antes de que Sumied tuviera el banco de la empresa, comprobado a mano (extracto del banco, ERP10), con su nota; 0 € con «sin pago anterior localizado». La lista de pagos a cuenta lo suma; sin nada aquí, no dice lo que le queda a una factura de antes.';
alter table public.conta_factura_pago_anterior enable row level security;
drop policy if exists conta_factura_pago_anterior_leer on public.conta_factura_pago_anterior;
create policy conta_factura_pago_anterior_leer on public.conta_factura_pago_anterior for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_factura_pago_anterior from anon;
grant select on public.conta_factura_pago_anterior to authenticated;
grant all on public.conta_factura_pago_anterior to service_role;

-- 8 · La relación del mes, con las simplificadas y el asiento de cada suplido recibido
-- El asiento de un suplido recibido, en breve: su estado (propuesto o validado), su número si lo tiene, su día y su importe.
create or replace function public._conta_qbo_asiento_breve(p_company uuid, p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $breve$
  select jsonb_build_object('id', e.id, 'estado', e.status, 'numero', e.number, 'fecha', e.entry_date,
           'cent', (select round(sum(l.debit) * 100)::bigint from public.journal_line l where l.entry_id = e.id))
    from public.journal_entry e where e.id = p_id and e.company_id = p_company
$breve$;
revoke all on function public._conta_qbo_asiento_breve(uuid, uuid) from public, anon, authenticated;
 -----------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261130T2230_r23n_facturas_simplificadas');
create or replace function public.conta_qbo_relacion_del_mes(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_m text; v_fin date; v_r record; v_partes jsonb; v_cobros jsonb := '[]'::jsonb; v_fuera jsonb := '[]'::jsonb;
  v_imp bigint; v_nueva bigint; v_exist bigint; v_fue bigint; v_resto bigint; v_i record; v_num text; v_tpv jsonb := '{}'::jsonb;
  v_cobrado bigint := 0; v_t_nueva bigint := 0; v_t_exist bigint := 0; v_t_pend bigint := 0; v_t_dif bigint := 0;
  v_facturas jsonb; v_total_f bigint; v_motivo text; v_prop text; v_rec record; v_todos boolean; v_n_rec int; v_x jsonb;
  v_cli int; v_nombre text; v_mesant date;
  v_claves text[]; v_supl bigint; v_t_supl bigint := 0; v_cta text; v_pagos jsonb := '[]'::jsonb; v_acuenta jsonb;
  v_sim record; v_desde date;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes <> date_trunc('month', p_mes)::date then raise exception 'El mes va como el día 1 del mes.' using errcode = '22023'; end if;
  v_m := to_char(p_mes, 'YYYY-MM'); v_fin := (p_mes + interval '1 month')::date; v_mesant := (p_mes - interval '1 month')::date;
  -- R23n · Desde cuándo se factura la empresa con Sumied (el primer mes con algo mandado a Cegid desde aquí): lo pagado de una
  -- factura antes de ese mes no está apuntado en Sumied (en QBO, noviembre de 2026).
  v_desde := coalesce((select min((i.mes || '-01')::date) from public.conta_cegid_incidencia i where i.company_id = p_company), p_mes);

  -- Las facturas de Cegid con su número entero («2026/1/2745») y su día.
  -- Los pagos con tarjeta que el CRM da por facturados: su factura de Cegid. Primero, con su cliente: la del mismo cliente
  -- e importe más cercana en el tiempo (hasta 62 días antes o 20 después: la factura final se hace después del pago) (y que ese pago sea también el más cercano para ella). Después, sin cliente: la
  -- única de ese importe y ese mismo día, si ningún otro pago la pide. Si no, sin número, con las posibles.
  with tpv as (
    select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, (t.pagado_en at time zone 'Europe/Madrid')::date dia, round(t.importe * 100)::bigint cent,
           coalesce(d.cliente, cc.codigo_cliente, t.cegid_codigo) cliente
      from public.conta_banco_cobro_tarjeta t
      left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
      left join public.conta_cobro_cliente cc on cc.company_id = t.company_id and cc.party_id = t.party_id
     where t.company_id = p_company and t.movement_id is not null and t.etapa = 'factura_final' and d.clave is null
       and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
  ), fac as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo num, f.serie || '/' || f.codigo corto, f.cliente, round(f.total * 100)::bigint cent, to_date(f.fecha_cegid::text, 'YYYYMMDD') dia
      from public.conta_cegid_factura f where f.company_id = p_company and f.fecha_cegid between 19000101 and 29991231 and f.total is not null
  ), usadas as (
    select d.factura corto from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
    union select pt.factura from public.conta_banco_decision_parte pt where pt.company_id = p_company
  ), a as (
    select t.clave, f.num, row_number() over (partition by t.clave order by abs(f.dia - t.dia), f.num) rc,
           row_number() over (partition by f.num order by abs(f.dia - t.dia), t.clave) rf
      from tpv t join fac f on f.cliente = t.cliente and f.cent = t.cent and f.dia between t.dia - 62 and t.dia + 20
     where t.cliente is not null and f.corto not in (select corto from usadas)
  ), pa as (select clave, num from a where rc = 1 and rf = 1),
  b as (
    select t.clave, f.num, count(*) over (partition by t.clave) nc, count(*) over (partition by f.num) nf
      from tpv t join fac f on f.cent = t.cent and f.dia = t.dia
     where t.clave not in (select clave from pa) and f.num not in (select num from pa) and f.corto not in (select corto from usadas)
  ), pb as (select clave, num from b where nc = 1 and nf = 1),
  posibles as (
    select t.clave, string_agg(distinct f.num, ', ') lista
      from tpv t join fac f on f.cent = t.cent and f.dia between t.dia - 31 and t.dia + 20 and (t.cliente is null or f.cliente = t.cliente)
     where t.clave not in (select clave from pa union select clave from pb) and f.corto not in (select corto from usadas)
       and f.num not in (select num from pa union select num from pb)
     group by t.clave
  )
  select coalesce(jsonb_object_agg(t.clave, jsonb_build_object('num', coalesce(pa.num, pb.num), 'por', case when pa.num is not null then 'cliente' when pb.num is not null then 'importe' end,
           'posibles', po.lista)), '{}'::jsonb) into v_tpv
    from tpv t left join pa on pa.clave = t.clave left join pb on pb.clave = t.clave left join posibles po on po.clave = t.clave;

  -- Los cobros del mes: GoCardless, banco (sin el abono del TPV ni la vía «otra») y tarjeta (cada pago con su abono);
  -- y los de meses de antes que se resolvieron para facturarse en este.
  for v_r in
    with gc as (
      select g.gc_id clave, 'GoCardless'::text via, 'gc'::text tipo, g.fecha, round(g.importe * 100)::bigint cent, array[g.gc_id] claves,
             (select c.codigo_cliente from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
                join public.conta_cobro_cliente c on c.company_id = mm.company_id and c.party_id = gcl.party_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id and c.codigo_cliente is not null limit 1) cliente_ficha,
             (select gcl.party_id from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
               where mm.company_id = g.company_id and mm.gc_id = g.mandato_gc_id limit 1) party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, null::date mes_origen, null::jsonb dpartes, null::uuid dcuenta, null::text dtitular, null::uuid dasiento
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= p_mes and g.fecha < v_fin and g.estado in ('confirmed', 'paid_out')
    ), bc as (
      select 'mov:' || b.movement_id clave, 'Banco'::text via, 'banco'::text tipo, b.fecha, round(b.importe * 100)::bigint cent,
             array['mov:' || b.movement_id, 'mov:' || b.movement_id || ':recargo'] || array(select 'mov:' || b.movement_id || ':l' || g from generate_series(2, 9) g) || coalesce((select array_agg(r.gc_id) from public.conta_banco_cobro_recibo r where r.company_id = b.company_id and r.movement_id = b.movement_id), '{}') claves,
             (select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = b.company_id and c.party_id = b.party_id) cliente_ficha, b.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, null::text etapa, b.estado, b.via via_banco, null::date mes_origen,
             (select jsonb_agg(jsonb_build_object('factura', pt.factura, 'cent', pt.cent) order by pt.factura) from public.conta_banco_decision_parte pt
               where pt.company_id = b.company_id and pt.clave = 'mov:' || b.movement_id and d.clave is not null) dpartes, d.cuenta_id dcuenta, d.titular dtitular, d.asiento_id dasiento
        from public.conta_banco_cobro b left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
       where b.company_id = p_company and b.mes = p_mes and b.estado <> 'tarjeta' and b.via <> 'otra'
    ), tj as (
      select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, 'Tarjeta'::text via, 'tarjeta'::text tipo, (t.pagado_en at time zone 'Europe/Madrid')::date fecha,
             round(t.importe * 100)::bigint cent, array[public._conta_qbo_clave_tpv(t.pagado_en, t.importe)]
               || array(select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) || ':l' || g from generate_series(2, 9) g) claves,
             coalesce((select c.codigo_cliente from public.conta_cobro_cliente c where c.company_id = t.company_id and c.party_id = t.party_id), t.cegid_codigo) cliente_ficha, t.party_id party,
             d.decision, d.factura dfactura, d.cliente dcliente, t.etapa, t.estado, null::text via_banco, null::date mes_origen,
             (select jsonb_agg(jsonb_build_object('factura', pt.factura, 'cent', pt.cent) order by pt.factura) from public.conta_banco_decision_parte pt
               where pt.company_id = t.company_id and pt.clave = d.clave) dpartes, d.cuenta_id dcuenta, d.titular dtitular, d.asiento_id dasiento
        from public.conta_banco_cobro_tarjeta t left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
       where t.company_id = p_company and t.movement_id is not null
         and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_mes and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
    ), antes as (
      select p.clave, case when p.clave like 'mov:%' then 'Banco' when p.clave like 'tpv:%' then 'Tarjeta' else 'GoCardless' end via, 'antes'::text tipo, p.mes fecha,
             round(p.importe * 100)::bigint cent, array[p.clave, regexp_replace(p.clave, '^gc:', ''), p.clave || ':recargo'] claves, null::int cliente_ficha, null::uuid party,
             null::text decision, null::text dfactura, null::int dcliente, null::text etapa, null::text estado, null::text via_banco, p.mes mes_origen, null::jsonb dpartes, null::uuid dcuenta, null::text dtitular, null::uuid dasiento
        from public.conta_factura_pendiente p
       where p.company_id = p_company and p.resuelto_mes = p_mes and p.mes < p_mes and p.resuelto_at is not null
    )
    select * from gc union all select * from bc union all select * from tj union all select * from antes order by fecha, clave
  loop
    v_imp := v_r.cent; v_partes := '[]'::jsonb; v_nueva := 0; v_exist := 0; v_fue := 0; v_supl := 0;
    -- R23k · Sus claves y las de sus partes repartidas a otro cliente («<clave>:reparto»): el mismo cobro.
    v_claves := v_r.claves || array(select x || ':reparto' from unnest(v_r.claves) x);
    v_cli := coalesce(v_r.dcliente,
      (select i.cliente from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves) order by i.gc_cobro_id limit 1),
      v_r.cliente_ficha);

    -- Lo que no es un cobro de un cliente: fuera entero, sin contar en lo cobrado.
    if v_r.decision = 'no_es_cobro' or v_r.estado = 'no_es_cobro' then
      v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_imp,
        'porque', case when v_r.decision = 'no_es_cobro' then 'QBO dijo que no es un cobro de un cliente.' else 'El banco lo da como que no es un cobro.' end));
      continue;
    end if;

    -- 1 · Lo que va en una factura nueva del mes: sus líneas mandadas (vivas), salvo las de «No se factura».
    for v_i in
      select i.gc_cobro_id, i.serie, i.cliente, round(i.total * 100)::bigint cent,
             case when i.numero_factura is not null then coalesce(i.ano_factura::text || '/', '') || coalesce(i.serie_factura, i.serie) || '/' || i.numero_factura end num_cegid,
             (select ci.number_text from public.conta_gc_cobro_factura gf join public.customer_invoice ci on ci.id = gf.invoice_id where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id limit 1) num_sumied,
             (select c.datos from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                 and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null limit 1) no_se_factura
        from public.conta_cegid_incidencia i
       where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = any (v_claves)
       order by i.gc_cobro_id
    loop
      if v_i.no_se_factura is not null and v_i.no_se_factura->>'motivo' = 'ya_facturado' then
        v_exist := v_exist + v_i.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_i.cent, 'factura', nullif(v_i.no_se_factura->>'factura', ''),
          'porque', 'Ya estaba facturado («No se factura»).'));
      elsif v_i.no_se_factura is not null and v_i.no_se_factura->>'motivo' = 'suplido_recibido' then
        -- R23m · Un suplido recibido (regla de QBO del 30/11): no es factura ni pago de factura; va a la 555 a nombre de quien sea.
        v_supl := v_supl + v_i.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'suplido_recibido', 'cent', v_i.cent, 'factura', null,
          'cuenta', v_i.no_se_factura->>'cuenta', 'titular', v_i.no_se_factura->>'titular',
          'asiento', public._conta_qbo_asiento_breve(p_company, nullif(v_i.no_se_factura->>'asiento_id', '')::uuid),
          'porque', format('Suplido recibido: a la %s de %s.', coalesce(v_i.no_se_factura->>'cuenta', '555'), coalesce(v_i.no_se_factura->>'titular', 'su titular'))));
      elsif v_i.no_se_factura is not null then
        v_fue := v_fue + v_i.cent;
        v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('clave', v_i.gc_cobro_id, 'fecha', v_r.fecha, 'via', v_r.via, 'importe_cent', v_i.cent,
          'porque', coalesce('No es un cliente: ' || nullif(v_i.no_se_factura->>'frase', ''), 'No es un cliente («No se factura»).')));
      else
        v_nueva := v_nueva + v_i.cent;
        v_num := coalesce(v_i.num_sumied, v_i.num_cegid);
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'nueva', 'cent', v_i.cent, 'factura', v_num, 'cliente', v_i.cliente, 'serie', v_i.serie,
          'porque', case when v_i.num_sumied is not null then 'En su factura de Sumied.' when v_i.num_cegid is not null then 'En su factura de Cegid.'
                         else 'En su factura del mes, por emitir.' end));
      end if;
    end loop;

    -- R23m · Lo que QBO dijo que es un suplido recibido (conta_banco_decision): todo lo que no esté ya en una línea.
    if v_r.decision = 'suplido_recibido' and v_imp - v_nueva - v_exist - v_fue - v_supl > 0 then
      v_cta := (select a.code from public.company_account a where a.id = v_r.dcuenta);
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'suplido_recibido', 'cent', v_imp - v_nueva - v_exist - v_fue - v_supl, 'factura', null,
        'cuenta', v_cta, 'titular', v_r.dtitular, 'asiento', public._conta_qbo_asiento_breve(p_company, v_r.dasiento), 'porque', format('Suplido recibido: a la %s de %s.', coalesce(v_cta, '555'), coalesce(v_r.dtitular, 'su titular'))));
      v_supl := v_imp - v_nueva - v_exist - v_fue;
    end if;

    -- R23n · Lo que QBO dijo que va en una factura simplificada (serie S, sin destinatario): todo lo que no esté ya en una
    -- línea. Es una factura nueva del mes: con su número si ya está emitida.
    if v_r.decision = 'simplificada' and v_imp - v_nueva - v_exist - v_fue - v_supl > 0 then
      select s.numero into v_sim from public._conta_qbo_simplificadas(p_company, p_mes) s where s.clave = v_r.clave;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'nueva', 'cent', v_imp - v_nueva - v_exist - v_fue - v_supl, 'factura', v_sim.numero,
        'cliente', null, 'serie', 'S', 'simplificada', true,
        'porque', case when v_sim.numero is not null then 'En su factura simplificada.' else 'En una factura simplificada (serie S, sin destinatario), por emitir.' end));
      v_nueva := v_imp - v_exist - v_fue - v_supl;
    end if;

    -- 2 · Lo que paga una factura que ya existía.
    -- R23l · Con lo que paga de cada factura (conta_banco_decision_parte): una parte por factura, con lo suyo; lo que
    -- quede (de una decisión de facturar, su línea nueva) ya está contado en 1.
    if v_r.dpartes is not null and v_r.decision in ('paga_factura', 'facturar') then
      for v_x in select * from jsonb_array_elements(v_r.dpartes) loop
        v_resto := least((v_x->>'cent')::bigint, greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0));
        continue when v_resto <= 0;
        v_num := (select f.ejercicio || '/' || f.serie || '/' || f.codigo from public.conta_cegid_factura f
                   where f.company_id = p_company and f.serie || '/' || f.codigo = v_x->>'factura' order by abs(f.ejercicio - extract(year from v_r.fecha)::int), f.ejercicio desc limit 1);
        v_exist := v_exist + v_resto;
        -- R23m · Lo pagado a cuenta de esa factura este mes (para «Pagos a cuenta de facturas de antes»).
        v_pagos := v_pagos || jsonb_build_array(jsonb_build_object('corto', v_x->>'factura', 'factura', coalesce(v_num, v_x->>'factura'), 'cliente', v_cli, 'cent', v_resto));
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_resto, 'factura', coalesce(v_num, v_x->>'factura'),
          'porque', case when v_r.decision = 'facturar' then 'QBO dijo que paga a cuenta de esta factura.' else 'QBO dijo qué facturas paga y cuánto de cada una.' end));
      end loop;
    elsif v_r.decision = 'paga_factura' then
      v_num := (select f.ejercicio || '/' || f.serie || '/' || f.codigo from public.conta_cegid_factura f
                 where f.company_id = p_company and f.serie || '/' || f.codigo = v_r.dfactura order by abs(f.ejercicio - extract(year from v_r.fecha)::int), f.ejercicio desc limit 1);
      v_x := jsonb_build_object('que', 'existente', 'cent', greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0), 'factura', coalesce(v_num, v_r.dfactura),
        'porque', 'QBO dijo qué factura paga.');
      if (v_x->>'cent')::bigint > 0 then v_exist := v_exist + (v_x->>'cent')::bigint; v_partes := v_partes || jsonb_build_array(v_x); end if;
    elsif v_r.tipo = 'tarjeta' and v_r.etapa = 'factura_final' and v_r.decision is null then
      v_x := v_tpv->v_r.clave;
      v_resto := greatest(v_imp - v_nueva - v_exist - v_fue - v_supl, 0);
      v_exist := v_exist + v_resto;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_resto, 'factura', v_x->>'num',
        'porque', case when v_x->>'por' = 'cliente' then 'El CRM la da por facturada: la de Cegid de su cliente y su importe.'
                       when v_x->>'por' = 'importe' then 'El CRM la da por facturada: la única de Cegid de ese importe y ese día.'
                       when v_x->>'posibles' is not null then 'El CRM la da por facturada; falta saber cuál es. Puede ser: ' || (v_x->>'posibles') || '.'
                       else 'El CRM la da por facturada; su número no está en lo leído de Cegid.' end));
    elsif v_r.tipo = 'banco' and v_r.decision is null and cardinality(v_r.claves) > 2 and v_cli is not null then
      -- Sus recibos de meses que ya tienen factura en Cegid (regla 1 de la respuesta 7): pagan esa factura.
      v_todos := true; v_n_rec := 0;
      -- Si nada suyo está mandado y su cliente tiene en Cegid una factura de lo que pagó entero, del mes de un recibo o
      -- del del cobro: paga esa (lo que pagó y la factura dicen lo mismo, recargo incluido).
      v_num := null;
      if v_nueva = 0 then
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_imp
           and date_trunc('month', to_date(f.fecha_cegid::text, 'YYYYMMDD'))::date in (
             select date_trunc('month', coalesce(g.fecha, v_r.fecha))::date from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
              where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave
             union select date_trunc('month', v_r.fecha)::date)
         order by f.fecha_cegid desc limit 1;
      end if;
      if v_num is not null then
        v_exist := v_imp;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_imp, 'factura', v_num,
          'porque', 'Sus recibos ya están facturados en Cegid, en esta factura de lo mismo que pagó.'));
      end if;
      for v_rec in
        select r.gc_id, round(r.importe * 100)::bigint cent, date_trunc('month', coalesce(g.fecha, v_r.fecha))::date mes_r,
               exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada', 'facturada') and i.gc_cobro_id = r.gc_id) mandado
          from public.conta_banco_cobro_recibo r left join public.conta_gc_cobro g on g.company_id = r.company_id and g.gc_id = r.gc_id
         where r.company_id = p_company and 'mov:' || r.movement_id = v_r.clave order by g.fecha, r.gc_id
      loop
        exit when v_exist = v_imp;
        v_n_rec := v_n_rec + 1;
        if v_rec.mandado then v_todos := false; continue; end if;
        -- La de su cliente en el mes del recibo: la que da lo que pagó, si la hay; si no, la de ese mes.
        select f.ejercicio || '/' || f.serie || '/' || f.codigo into v_num from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_rec.mes_r
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') < (v_rec.mes_r + interval '1 month')::date
         order by (round(f.total * 100) = v_imp) desc, (round(f.total * 100) = v_rec.cent) desc, f.fecha_cegid desc limit 1;
        if v_num is null then v_todos := false; continue; end if;
        v_exist := v_exist + v_rec.cent;
        v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'existente', 'cent', v_rec.cent, 'factura', v_num,
          'porque', format('Su recibo de %s ya está facturado en Cegid.', public._conta_gestoria_mes(v_rec.mes_r))));
      end loop;
      -- Sin nada mandado y con todos sus recibos facturados, el recargo va con ellos: paga la factura que ya existe.
      if v_todos and v_n_rec > 0 and v_nueva = 0 and v_imp - v_exist > 0 then
        v_partes := jsonb_set(v_partes, array[(jsonb_array_length(v_partes) - 1)::text, 'cent'], to_jsonb(((v_partes->-1->>'cent')::bigint + v_imp - v_exist)));
        v_exist := v_imp;
      end if;
    end if;

    -- 3 · Lo que queda: falta saber de quién es o qué paga. Con lo que dice Pendientes, si está.
    v_resto := v_imp - v_nueva - v_exist - v_fue - v_supl;
    if v_resto > 0 then
      select p.motivo into v_motivo from public.conta_factura_pendiente p
       where p.company_id = p_company and p.deshecho_at is null and p.resuelto_at is null
         and (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave or (v_r.party is not null and p.clave like 'ficha:%' and p.clave like '%' || v_r.party::text))
       order by (p.clave = v_r.clave or p.clave = 'gc:' || v_r.clave) desc limit 1;
      -- Un pago del banco o con tarjeta: si su cliente tiene una sola factura de Cegid de ese importe, este mes o el de
      -- antes, que nadie paga ya por decisión de QBO, se propone (no se da por hecha: la confirma QBO). Un recibo de
      -- GoCardless es la cuota de este mes, no paga la de antes: no se propone.
      v_prop := null;
      if v_cli is not null and v_r.tipo <> 'gc' then
        select min(f.ejercicio || '/' || f.serie || '/' || f.codigo) into v_prop from public.conta_cegid_factura f
         where f.company_id = p_company and f.cliente = v_cli and round(f.total * 100) = v_resto
           and to_date(f.fecha_cegid::text, 'YYYYMMDD') >= v_mesant and to_date(f.fecha_cegid::text, 'YYYYMMDD') < v_fin
           and f.serie || '/' || f.codigo not in (select d.factura from public.conta_banco_decision d where d.company_id = p_company and d.decision = 'paga_factura' and d.factura is not null
                                                  union select pt.factura from public.conta_banco_decision_parte pt where pt.company_id = p_company)
        having count(*) = 1;
      end if;
      v_partes := v_partes || jsonb_build_array(jsonb_build_object('que', 'pendiente', 'cent', v_resto, 'factura', null, 'propuesta', v_prop,
        'porque', coalesce(v_motivo, case when v_r.tipo = 'gc' then 'Aún no está en ninguna factura del mes ni en Pendientes.'
                                          when v_r.decision = 'facturar' then 'QBO dijo que se factura y aún no está en la factura del mes.'
                                          else 'Falta saber de quién es o qué paga.' end)));
    end if;

    v_cobrado := v_cobrado + v_imp - v_fue;
    v_t_nueva := v_t_nueva + v_nueva; v_t_exist := v_t_exist + v_exist; v_t_pend := v_t_pend + greatest(v_resto, 0); v_t_supl := v_t_supl + v_supl;
    v_t_dif := v_t_dif + least(v_resto, 0);
    v_nombre := (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = v_cli limit 1);
    v_cobros := v_cobros || jsonb_build_array(jsonb_build_object('clave', v_r.clave, 'fecha', v_r.fecha, 'via', v_r.via, 'cliente', v_cli, 'nombre', v_nombre,
      'importe_cent', v_imp - v_fue, 'nueva_cent', v_nueva, 'existente_cent', v_exist, 'pendiente_cent', greatest(v_resto, 0), 'diferencia_cent', least(v_resto, 0),
      'suplido_recibido_cent', v_supl,
      'donde', case when least(v_resto, 0) < 0 then 'no_cuadra'
                    when (v_nueva > 0)::int + (v_exist > 0)::int + (v_resto > 0)::int + (v_supl > 0)::int > 1 then 'varias'
                    when v_nueva > 0 then 'nueva' when v_exist > 0 then 'existente' when v_supl > 0 then 'suplido_recibido' when v_resto > 0 then 'pendiente' else 'fuera' end,
      'de_antes', v_r.mes_origen, 'partes', v_partes));
  end loop;

  -- Las facturas del mes: las de Sumied (emitidas o por emitir) y las de Cegid de ese mes.
  -- R23n · Y las simplificadas (serie S, sin destinatario), emitidas o por emitir, cada una con su cobro (día, vía e
  -- importe) y la nota interna de QBO sobre quién pagó, que no sale en la factura.
  with emitidas as (
    select ci.number_text numero, ci.issue_date fecha, e.cliente, round(ci.total * 100)::bigint total_cent, 'sumied'::text origen,
           case when e.prueba then 'prueba' else 'emitida' end estado, e.serie, false simplificada, null::jsonb cobro, null::text nota
      from public.conta_factura_sumied_emitida e join public.customer_invoice ci on ci.id = e.invoice_id
     where e.company_id = p_company and e.mes = v_m
  ), simplificadas as (
    select s.numero, s.fecha_factura fecha, null::int cliente, coalesce(s.total_cent, s.cent) total_cent, 'sumied'::text origen,
           case when s.invoice_id is null then 'por_emitir' else 'emitida' end estado, 'S'::text serie, true simplificada,
           jsonb_build_object('fecha', s.fecha, 'via', s.via, 'cent', s.cent) cobro, s.nota
      from public._conta_qbo_simplificadas(p_company, p_mes) s
  ), por_emitir as (
    select null::text numero, null::date fecha, i.cliente, sum(round(i.total * 100))::bigint total_cent, 'sumied'::text origen, 'por_emitir'::text estado, i.serie,
           false simplificada, null::jsonb cobro, null::text nota
      from public.conta_cegid_incidencia i
     where i.company_id = p_company and i.mes = v_m and i.estado in ('mandando', 'mandada') and i.numero_factura is null
       and not exists (select 1 from public.conta_gc_cobro_factura gf where gf.company_id = i.company_id and gf.gc_id = i.gc_cobro_id)
       and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente)
       and not exists (select 1 from public.conta_factura_correccion c where c.company_id = i.company_id and c.mes = p_mes and c.serie = i.serie and c.cliente = i.cliente
                         and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null)
     group by i.serie, i.cliente
  ), cegid as (
    select f.ejercicio || '/' || f.serie || '/' || f.codigo numero, to_date(f.fecha_cegid::text, 'YYYYMMDD') fecha, f.cliente, round(coalesce(f.total, 0) * 100)::bigint total_cent,
           'cegid'::text origen, 'emitida'::text estado, f.serie, false simplificada, null::jsonb cobro, null::text nota
      from public.conta_cegid_factura f
     where f.company_id = p_company and f.fecha_cegid >= to_char(p_mes, 'YYYYMMDD')::bigint and f.fecha_cegid < to_char(v_fin, 'YYYYMMDD')::bigint
  ), todas as (select * from emitidas union all select * from simplificadas union all select * from por_emitir union all select * from cegid)
  select coalesce(jsonb_agg(jsonb_build_object('numero', t.numero, 'fecha', t.fecha, 'cliente', t.cliente,
           'nombre', case when t.simplificada then 'Factura simplificada (sin destinatario)'
                          else (select p.name from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.codigo_cliente = t.cliente limit 1) end,
           'total_cent', t.total_cent, 'origen', t.origen, 'estado', t.estado, 'serie', t.serie)
           || case when t.simplificada then jsonb_build_object('simplificada', true, 'cobro', t.cobro, 'nota', t.nota) else '{}'::jsonb end
           order by t.origen desc, t.estado <> 'por_emitir', t.fecha nulls last, t.numero, t.cliente), '[]'::jsonb), coalesce(sum(t.total_cent), 0)
    into v_facturas, v_total_f from todas t;

  -- R23m · Los pagos a cuenta de facturas que ya existían (lo que QBO dijo que paga de cada una): la factura, su total, lo
  -- pagado este mes, lo pagado antes y lo que le queda. Solo las que este mes no se pagan enteras.
  -- R23n (Julio, 30/11) · Sumied apunta lo pagado de cada factura desde el primer mes que factura: lo de antes no está en Sumied.
  -- Lo pagado antes es lo apuntado en Sumied (partes de meses de antes) más lo comprobado a mano (conta_factura_pago_anterior,
  -- con su nota). Una factura de antes de ese mes sin nada comprobado no dice lo que le queda: lo dice así, sin inventar deuda.
  select coalesce(jsonb_agg(x order by x->>'factura'), '[]'::jsonb) into v_acuenta from (
    select jsonb_build_object('factura', min(p->>'factura'), 'cliente', min((p->>'cliente')::int),
             'nombre', (select pa.name from public.conta_cobro_cliente c join public.party pa on pa.id = c.party_id where c.company_id = p_company and c.codigo_cliente = min((p->>'cliente')::int) limit 1),
             'fecha_factura', f.dia, 'total_cent', f.cent, 'pagado_mes_cent', sum((p->>'cent')::bigint),
             'pagado_antes_cent', coalesce(an.cent, 0) + coalesce(pa.cent, 0),
             'antes_conocido', f.dia >= v_desde or coalesce(pa.n, 0) > 0,
             'antes_nota', case when f.dia >= v_desde or coalesce(pa.n, 0) > 0 then pa.nota
                                else format('Pagos anteriores al %s: no están en Sumied.', to_char(v_desde, 'DD/MM/YYYY')) end,
             'queda_cent', case when f.dia >= v_desde or coalesce(pa.n, 0) > 0 then f.cent - sum((p->>'cent')::bigint) - coalesce(an.cent, 0) - coalesce(pa.cent, 0) end) x
      from jsonb_array_elements(v_pagos) p
      left join lateral (select round(cf.total * 100)::bigint cent, cf.ejercicio, to_date(cf.fecha_cegid::text, 'YYYYMMDD') dia from public.conta_cegid_factura cf
                          where cf.company_id = p_company and cf.serie || '/' || cf.codigo = p->>'corto' order by cf.ejercicio desc limit 1) f on true
      left join lateral (select sum(pt.cent)::bigint cent from public.conta_banco_decision_parte pt
                          where pt.company_id = p_company and pt.factura = p->>'corto'
                            and coalesce((select b.mes from public.conta_banco_cobro b where 'mov:' || b.movement_id = pt.clave and b.company_id = p_company),
                                         (select date_trunc('month', t.pagado_en at time zone 'Europe/Madrid')::date from public.conta_banco_cobro_tarjeta t
                                           where t.company_id = p_company and public._conta_qbo_clave_tpv(t.pagado_en, t.importe) = pt.clave)) < p_mes) an on true
      left join lateral (select count(*)::int n, sum(x.cent)::bigint cent, string_agg(x.nota, ' · ' order by x.fecha nulls last, x.at) nota
                           from public.conta_factura_pago_anterior x
                          where x.company_id = p_company and x.factura = p->>'corto' and x.ejercicio = f.ejercicio) pa on true
     group by p->>'corto', f.cent, f.dia, an.cent, pa.n, pa.cent, pa.nota
    having f.cent is null or sum((p->>'cent')::bigint) <> f.cent) y;

  return jsonb_build_object(
    'mes', v_m, 'pagos_a_cuenta', v_acuenta,
    'facturas', v_facturas, 'total_facturas', v_total_f, 'total_cobros', v_cobrado,
    'cobrado_cent', v_cobrado, 'con_factura_nueva_cent', v_t_nueva, 'con_factura_existente_cent', v_t_exist, 'pendiente_cent', v_t_pend,
    'suplido_recibido_cent', v_t_supl,
    'diferencia_cent', v_cobrado - v_t_nueva - v_t_exist - v_t_pend - v_t_supl, 'cuadra', v_cobrado = v_t_nueva + v_t_exist + v_t_pend + v_t_supl,
    'cobros', v_cobros, 'fuera', v_fuera,
    'leido_at', now(),
    'frase', format('Cobrado %s € · con factura %s € ·%s pendiente de aplicar %s € · diferencia %s €', public._conta_qbo_eur(v_cobrado),
      public._conta_qbo_eur(v_t_nueva + v_t_exist), case when v_t_supl > 0 then format(' suplidos recibidos %s € ·', public._conta_qbo_eur(v_t_supl)) else '' end,
      public._conta_qbo_eur(v_t_pend), public._conta_qbo_eur(v_cobrado - v_t_nueva - v_t_exist - v_t_pend - v_t_supl)));
end $$;

comment on function public.conta_qbo_relacion_del_mes(uuid, date) is
  'R23f · La relación de cobros y facturas de un mes (acuerdo con el X36): cada cobro, en su factura nueva, en la factura que ya existía que paga o pendiente de aplicar; lo que no es un cobro, fuera. Las facturas del mes (Sumied y Cegid) con número, fecha, cliente y total. R23k: cada cobro cuenta también sus partes repartidas a otro cliente («<clave>:reparto»). R23l: un cobro con partes (conta_banco_decision_parte) va en esas facturas, una parte por factura. R23m: un suplido recibido (decisión o «No se factura») no es factura ni pago de factura: va a la 555 de su titular y cuadra al céntimo. R23n: un cobro en una factura simplificada (serie S) va en una factura nueva del mes; la lista de facturas lleva cada simplificada con su cobro y su nota interna. Solo lee.';
