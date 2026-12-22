-- supabase/migrations/20261223T1300_1udvoo_esp7b_con_permiso.sql
--
-- ESP7b · LO QUE SE CONSULTA, CON UN SÍ, SE IGUALA (22/12). La ESP7 pregunta por lo que no toca sola (2025, lo de antes del día de inicio, un trimestre
-- presentado, un mes cerrado), pero solo dejaba contestar «Dejarlo así». Ahora un administrador puede decir también «Como en ERP10», y Sumied lo hace
-- en la vuelta siguiente, leyendo ERP10 en ese momento y con su copia de cómo estaba. Sin ese sí, todo sigue igual: nada de eso se toca.
--   · El sí vale para lo que solo tiene pega por su fecha. Lo que tiene algo enganchado en Sumied (el banco, un modelo presentado aquí, algo que
--     corrigió una persona) o salió de Sumied sigue sin poderse igualar.
--   · Y entra lo que ERP10 tiene de antes del día de inicio y Sumied no (tipo «nuevo»), que hasta ahora solo se enseñaba.
--   · Tampoco basta si lleva IVA de un trimestre presentado en Sumied, si Sumied parece tener ya lo que falta con otro número, o si al borrar un asiento su
--     factura se quedaría suelta: se dice y lo mira una persona.
-- Añade una columna (conta_erp10_cambio.con_permiso) y deja que conta_erp10_cambio_hecho.tipo sea «nuevo». No escribe en ninguna fila.
--
-- cambia: public._conta_erp10_cambio_por_que · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public.conta_erp10_cambios_pendientes · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public.conta_erp10_cambio_igualar · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public.conta_erp10_cambios_ver · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public.conta_erp10_cambio_decidir · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public._conta_traer_lo_nuevo · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public.conta_erp10_cambio_hecho · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- cambia: public.conta_erp10_cambio · prueba: supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261223T1300_1udvoo_esp7b_con_permiso.down.sql

-- Las seis que cambian, como están ahora (para la vuelta atrás).
select public._respaldar_funcion('public._conta_erp10_cambio_por_que(uuid, uuid, boolean, boolean, date, date)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._respaldar_funcion('public.conta_erp10_cambios_pendientes(uuid, boolean)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._respaldar_funcion('public.conta_erp10_cambio_igualar(uuid, text, jsonb, text)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._respaldar_funcion('public.conta_erp10_cambios_ver(uuid)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._respaldar_funcion('public.conta_erp10_cambio_decidir(uuid, text, text, text)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._respaldar_funcion('public._conta_traer_lo_nuevo(uuid, date, date, jsonb, text, boolean)', '20261223T1300_1udvoo_esp7b_con_permiso');

alter table public.conta_erp10_cambio add column if not exists con_permiso boolean not null default false;
comment on column public.conta_erp10_cambio.con_permiso is 'ESP7b · El sí (pedido_en) se dio sabiendo que no se iguala solo por su fecha. Un sí dado con el mes abierto no vale si después se cierra.';
alter table public.conta_erp10_cambio_hecho drop constraint if exists conta_erp10_cambio_hecho_tipo_check;
alter table public.conta_erp10_cambio_hecho add constraint conta_erp10_cambio_hecho_tipo_check check (tipo in ('cambiado', 'borrado', 'nuevo'));

-- ── 1 · Por qué no se iguala: su fecha (se puede con un sí) o lo que tiene enganchado (no se puede) ─────────────────────
-- Lo enganchado de un asiento traído (null: nada). Es lo que ya miraba _conta_erp10_cambio_por_que, aparte.
create or replace function public._conta_erp10_cambio_enganche(p_company uuid, p_entry uuid, p_fecha date, p_fecha_erp10 date)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare v text; v_e public.journal_entry;
begin
  select * into v_e from public.journal_entry where id = p_entry;
  if v_e.fiscal_year_id is distinct from (select y.id from public.fiscal_year y where y.company_id = p_company and coalesce(p_fecha_erp10, p_fecha) between y.starts_on and y.ends_on) then
    return 'En ERP10 ha cambiado de ejercicio.';
  end if;
  select 'En Sumied ' || q.que || ': eso hay que mirarlo antes.' into v from (
    select 'está casado con el banco' as que where exists (select 1 from public.bank_match b where b.journal_entry_id = p_entry)
    union all select 'su factura tiene un pago o un cobro apuntado' where
      exists (select 1 from public.supplier_invoice_payment p join public.supplier_invoice s on s.id = p.invoice_id where s.journal_entry_id = p_entry or p.entry_id = p_entry)
      or exists (select 1 from public.supplier_invoice s where s.journal_entry_id = p_entry and s.payment_entry_id is not null)
      or exists (select 1 from public.customer_invoice_payment p join public.customer_invoice c on c.id = p.invoice_id where c.entry_id = p_entry or p.entry_id = p_entry)
      or exists (select 1 from public.supplier_batch b where b.payment_entry_id = p_entry)
    union all select 'su factura tiene una rectificativa' where exists (select 1 from public.customer_invoice r join public.customer_invoice c on c.id = r.corrects_id where c.entry_id = p_entry)
      or exists (select 1 from public.supplier_invoice r join public.supplier_invoice s on s.id = r.corrects_invoice_id where s.journal_entry_id = p_entry)
    union all select 'es de un bien de inversión' where exists (select 1 from public.investment_good g where g.entry_id = p_entry) or exists (select 1 from public.investment_good_regularization g where g.entry_id = p_entry)
    union all select 'es de un cierre de ejercicio' where exists (select 1 from public.fiscal_year_closing c where p_entry in (c.closing_entry_id, c.regularization_entry_id, c.opening_entry_id))
    union all select 'es el asiento de un modelo' where exists (select 1 from public.tax_return t where p_entry in (t.liquidation_entry_id, t.payment_entry_id))
    union all select 'está en un modelo ya presentado' where exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id join public.tax_return r on r.id = t.tax_return_id
                                                                    where l.entry_id = p_entry and (r.filed_at is not null or r.status not in ('pending', 'draft', 'reviewed')))
    union all select 'lo ha corregido una persona' where exists (select 1 from public.journal_correction c where c.entry_id = p_entry)
      or exists (select 1 from public.conta_recibida_modificada m where m.entry_id = p_entry) or exists (select 1 from public.conta_asiento_modificado m where m.entry_id = p_entry)
      or exists (select 1 from public.conta_tesoreria_modificada m where m.entry_id = p_entry)
      or exists (select 1 from public.journal_entry o where o.reverses_entry_id = p_entry or o.voided_by_entry_id = p_entry)
    union all select 'ya se envió fuera' where exists (select 1 from public.external_send x where x.entry_id = p_entry)
  ) q limit 1;
  return v;
end $$;

create or replace function public._conta_erp10_cambio_por_que(p_company uuid, p_entry uuid, p_de_sumied boolean, p_varios boolean, p_fecha date, p_fecha_erp10 date)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare v text; v_e public.journal_entry;
begin
  v := coalesce(public._conta_erp10_cambio_fecha_cerrada(p_company, p_fecha), case when p_fecha_erp10 is not null then public._conta_erp10_cambio_fecha_cerrada(p_company, p_fecha_erp10) end);
  if p_entry is null then return coalesce(v, 'Sumied no lo tiene.'); end if;
  select * into v_e from public.journal_entry where id = p_entry;
  if p_de_sumied or p_varios or v_e.source_type <> 'migrated' then
    return coalesce((select format('Es la factura %s, que se hizo en Sumied: se corrige desde la factura, o en ERP10 si el error está allí.', i.number_text) from public.customer_invoice i where i.entry_id = p_entry limit 1),
                    'Se hizo en Sumied y salió de aquí a ERP10: hay que decidir cuál de los dos está bien.') || coalesce(' ' || v, '');
  end if;
  if v is not null then return v; end if;
  return public._conta_erp10_cambio_enganche(p_company, p_entry, p_fecha, p_fecha_erp10);
end $$;

-- IVA de un trimestre presentado en Sumied, en lo que hay o en lo que llega: eso, ni con un sí (null: no lo hay).
create or replace function public._conta_erp10_cambio_iva_cerrado(p_company uuid, p_entry uuid, p_fecha date, p_fecha_erp10 date, p_datos jsonb)
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare v_iva jsonb := coalesce(public.conta_iva_presentado(p_company, p_fecha), public.conta_iva_presentado(p_company, p_fecha_erp10));
begin
  if v_iva is null then return null; end if;
  if exists (select 1 from public.vat_book_entry b where b.entry_id = p_entry) or exists (select 1 from public.journal_line l where l.entry_id = p_entry and l.vat_book is not null)
     or p_datos->'facturas'->0 is not null or jsonb_path_exists(p_datos, '$.asientos[*].apuntes[*].iva') then
    return format('Lleva IVA y el %s de %s ya está presentado.', v_iva->>'periodo', v_iva->>'ejercicio');
  end if;
  return null;
end $$;

-- ¿Basta con que un administrador diga que sí? Solo cuando la única pega es la fecha.
create or replace function public._conta_erp10_cambio_con_permiso(p_cambio public.conta_erp10_cambio)
returns boolean
language plpgsql
stable security definer
set search_path = public
as $$
begin
  if p_cambio.se_puede or p_cambio.de_sumied or p_cambio.buscar or p_cambio.estado <> 'consultar' then return false; end if;
  if p_cambio.tipo = 'nuevo' then return true; end if;
  if public._conta_erp10_cambio_iva_cerrado(p_cambio.company_id, p_cambio.entry_id, p_cambio.fecha, null, null) is not null then return false; end if;
  return exists (select 1 from public.journal_entry j where j.id = p_cambio.entry_id and j.source_type = 'migrated' and j.status = 'validado')
     and public._conta_erp10_cambio_enganche(p_cambio.company_id, p_cambio.entry_id, p_cambio.fecha, null) is null;
end $$;

-- ── 2 · Lo que toca hacer: también lo que alguien ha dicho que sí ───────────────────────────────────────────────────────
create or replace function public.conta_erp10_cambios_pendientes(p_company uuid, p_igualar boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare c_golpe constant int := 10; v_n int; v_inicio date := public.conta_dia_de_inicio(p_company); v_igualar jsonb := '[]';
begin
  -- Un sí dado con el mes abierto, y que ya no lo está: se vuelve a preguntar.
  if p_igualar then
    update public.conta_erp10_cambio c set pedido_en = null, pedido_por = null where c.company_id = p_company and c.estado = 'consultar' and c.pedido_en is not null and not c.se_puede and not c.con_permiso;
  end if;
  if p_igualar and exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company)
     and not exists (select 1 from public.conta_erp10_envio v where v.company_id = p_company and v.estado = 'enviando' and v.cambiado_en > now() - interval '30 minutes') then
    -- Los que ya se intentaron y no se pudo tienen su motivo, y no cuentan.
    select count(*) into v_n from public.conta_erp10_cambio c where c.company_id = p_company and c.estado in ('visto', 'consultar') and c.se_puede and c.pedido_en is null and (c.frenado or c.mirado_en is null);
    if v_n > c_golpe then
      update public.conta_erp10_cambio c set frenado = true, estado = 'consultar', consultado_en = coalesce(consultado_en, now()),
             motivo = format('Hay %s cambios de golpe en ERP10: no se toca ninguno hasta que alguien diga que sí.', v_n)
       where c.company_id = p_company and c.estado in ('visto', 'consultar') and c.se_puede and c.pedido_en is null and c.mirado_en is null and not c.buscar;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('clave', q.clave, 'tipo', q.tipo)), '[]') into v_igualar from (
      select c.clave, c.tipo from public.conta_erp10_cambio c
       where c.company_id = p_company and c.estado in ('visto', 'consultar') and not c.buscar
         -- Lo que se puede, o lo que alguien ha dicho que sí (conta_erp10_cambio_decidir no deja decirlo de lo demás). Lo nuevo, solo con ese sí.
         and ((c.pedido_en is not null and (c.se_puede or c.con_permiso)) or (c.se_puede and c.tipo in ('cambiado', 'borrado')))
         and c.primero_en < now() - interval '8 minutes' and (c.pedido_en is not null or not c.frenado)
         and (c.mirado_en is null or c.mirado_en < now() - interval '3 hours' or c.pedido_en > c.mirado_en)
       order by c.pedido_en nulls last, c.tipo, c.fecha, c.clave limit 10) q;
  end if;
  return jsonb_build_object('igualar', v_igualar,
    'buscar', coalesce((select jsonb_agg(q.clave) from (select c.clave from public.conta_erp10_cambio c where c.company_id = p_company and c.buscar and c.estado in ('visto', 'consultar', 'aceptado')
                                                         order by c.visto_en, c.clave limit 15) q), '[]'),
    -- Las facturas traídas desde el día de inicio, cada una una vez al día.
    'facturas', coalesce((select jsonb_agg(q.clave) from (
        select j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number as clave, f.mirada_en
          from public.journal_entry j
          left join public.conta_erp10_cambio_factura f on f.company_id = j.company_id and f.clave = j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number
         where j.company_id = p_company and j.external_program = 'ERP10' and j.status = 'validado' and v_inicio is not null and j.entry_date >= v_inicio
           and public._conta_erp10_cambio_fecha_cerrada(p_company, j.entry_date) is null
           and (exists (select 1 from public.supplier_invoice s where s.journal_entry_id = j.id and s.source = 'traida') or exists (select 1 from public.customer_invoice c where c.entry_id = j.id and c.origin = 'traida'))
           and (f.mirada_en is null or f.mirada_en < now() - interval '24 hours')
         order by f.mirada_en nulls first, 1 limit 5) q), '[]'));
end $$;

-- ── 3 · Igualar con permiso, y traer lo que falta ───────────────────────────────────────────────────────────────────────
-- _conta_traer_lo_nuevo para lo de antes del día de inicio. Con este permiso, puesto solo por conta_erp10_cambio_igualar y solo mientras trae ese documento, no.
do $$
declare v_def text; v_de constant text := 'if p_desde < v_inicio then'; v_a constant text := 'if p_desde < v_inicio and coalesce(current_setting(''folvy.erp10_con_permiso'', true), '''') <> p_company::text then';
begin
  select pg_get_functiondef('public._conta_traer_lo_nuevo(uuid, date, date, jsonb, text, boolean)'::regprocedure) into v_def;
  if strpos(v_def, v_a) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, v_de, ''))) <> length(v_de) then raise exception 'ESP7b: _conta_traer_lo_nuevo no es la que se esperaba. No se cambia nada.'; end if;
  execute replace(v_def, v_de, v_a);
end $$;

-- Un documento que ERP10 tiene y Sumied no, de antes del día de inicio, con el sí de alguien: entra como lo nuevo (el mismo camino, con su factura).
-- La llama solo conta_erp10_cambio_igualar, con sus candados ya puestos.
create or replace function public._conta_erp10_cambio_meter(p_cambio public.conta_erp10_cambio, p_datos jsonb, p_no text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_motivo text := p_no; v_fecha date := (p_datos->'asientos'->0->>'fecha')::date; v_r jsonb; v_id uuid;
begin
  -- Lo mismo que mira la traída sola antes de meter algo (conta_erp10_traida_sola_meter): el IVA presentado, y si Sumied ya lo tiene con otro número.
  if v_motivo is null then v_motivo := public._conta_erp10_cambio_iva_cerrado(p_cambio.company_id, null, v_fecha, null, p_datos); end if;
  if v_motivo is null then
    -- Lo que ERP10 sigue teniendo: lo traído, menos lo que ya se sabe que falta allí.
    v_motivo := public._conta_erp10_parecido(p_cambio.company_id, p_datos->'asientos'->0, p_datos->'facturas'->0, array(
      select k.clave from (
        select j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number as clave from public.journal_entry j
         where j.company_id = p_cambio.company_id and j.external_program = 'ERP10' and j.entry_date = v_fecha
        union
        select coalesce(e.erp10_ejercicio, to_char(j.entry_date, 'YYYY')) || '|' || btrim(e.erp10_serie) || '|' || e.erp10_documento from public.conta_erp10_envio e join public.journal_entry j on j.id = e.entry_id
         where e.company_id = p_cambio.company_id and e.estado = 'en_erp10' and e.erp10_documento is not null and j.entry_date = v_fecha) k
       where not exists (select 1 from public.conta_erp10_cambio c where c.company_id = p_cambio.company_id and c.clave = k.clave and c.tipo = 'borrado' and c.estado in ('visto', 'consultar', 'aceptado'))));
    if v_motivo = '=a_mano' then v_motivo := 'Es algo de Sumied que alguien metió a mano en ERP10: ya está.'; end if;
  end if;
  if v_motivo is null then
    begin
      perform set_config('folvy.erp10_con_permiso', p_cambio.company_id::text, true);
      v_r := public._conta_traer_lo_nuevo(p_cambio.company_id, v_fecha, v_fecha, p_datos, 'Sumied (cambio en ERP10)', true);
      perform set_config('folvy.erp10_con_permiso', '', true);
      select j.id into v_id from public.journal_entry j where j.import_run_id = (v_r->>'carga')::uuid;
      if v_id is null then raise exception 'ERP10 no ha dado el asiento entero.' using errcode = '23514'; end if;
      perform public._conta_traida_sola_casar(p_cambio.company_id, v_id);
      insert into public.conta_erp10_cambio_hecho (company_id, account_id, clave, tipo, fecha, numero, que, importe_antes, importe_despues, antes, despues, pedido_por)
      values (p_cambio.company_id, p_cambio.account_id, p_cambio.clave, 'nuevo', v_fecha, p_cambio.numero, p_cambio.que, null,
              (select coalesce(sum(greatest(q.n, 0)), 0) from (select sum(l.debit - l.credit) as n from public.journal_line l where l.entry_id = v_id group by l.company_account_id) q),
              '{}', public._conta_erp10_cambio_copia(v_id), p_cambio.pedido_por);
    exception when sqlstate '23514' or sqlstate 'P0001' or sqlstate '23505' or sqlstate '22023' or sqlstate '23503' or sqlstate '42501' then
      v_motivo := left(regexp_replace(sqlerrm, '^No se ha traído nada: |: no se ha traído nada\.$', '', 'g'), 300);
    end;
  end if;
  update public.conta_erp10_cambio set mirado_en = now(), estado = case when v_motivo is null then 'igualado' else 'consultar' end, motivo = v_motivo, entry_id = coalesce(v_id, entry_id),
         igualado_en = case when v_motivo is null then now() end, consultado_en = case when v_motivo is not null then coalesce(consultado_en, now()) end, frenado = false, pedido_en = null
   where company_id = p_cambio.company_id and clave = p_cambio.clave;
  return jsonb_build_object('estado', case when v_motivo is null then 'igualado' else 'consultar' end, 'motivo', v_motivo);
end $$;

-- La de la ESP7, con el sí de alguien (v_permiso) y lo nuevo. Lo demás, igual.
create or replace function public.conta_erp10_cambio_igualar(p_company uuid, p_clave text, p_datos jsonb, p_no text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.conta_erp10_cambio; v_e public.journal_entry; v_n public.journal_entry; v_a jsonb := p_datos->'asientos'->0; v_fecha date := (p_datos->'asientos'->0->>'fecha')::date;
  v_motivo text; v_antes jsonb; v_r jsonb; v_rec public.supplier_invoice; v_emi public.customer_invoice; v_rec2 public.supplier_invoice; v_emi2 public.customer_invoice;
  v_pagado numeric := 0; v_con_factura boolean; v_despues jsonb; r record; v_permiso boolean;
begin
  -- Quien contabiliza escribe y luego pide número. Aquí, en el mismo orden (las tablas, y luego el número) y sin esperar: si hay alguien, otra vez será.
  -- 800 ms es menos de lo que Postgres tarda en ver un abrazo (1 s): el que cede es siempre este.
  perform set_config('lock_timeout', '800ms', true);
  begin
    perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || p_company::text, 0));
    lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
    perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || p_company, 0));
  exception when lock_not_available then
    return jsonb_build_object('estado', 'espera', 'motivo', null);
  end;
  if not exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company) then
    raise exception 'En esa empresa solo se miran los cambios de ERP10: no se cambia nada.' using errcode = '23514';
  end if;
  select * into v_c from public.conta_erp10_cambio where company_id = p_company and clave = p_clave for update;
  if v_c.company_id is null or v_c.estado not in ('visto', 'consultar') or not (v_c.se_puede or (v_c.pedido_en is not null and v_c.con_permiso)) or v_c.buscar or v_c.primero_en > now() - interval '8 minutes' or (v_c.frenado and v_c.pedido_en is null) then
    -- Acaba de cambiar otra vez, o ya no toca: se verá en otra pasada.
    return jsonb_build_object('estado', 'espera', 'motivo', null);
  end if;
  -- Alguien ha dicho que sí a algo que solo tenía pega por su fecha.
  v_permiso := not v_c.se_puede;
  if p_datos is not null and (jsonb_array_length(p_datos->'asientos') is distinct from 1 or jsonb_array_length(coalesce(p_datos->'facturas', '[]'::jsonb)) > 1
     or (left(v_a->>'fecha', 4) || '|' || btrim(v_a->>'serie') || '|' || (v_a->>'documento')) is distinct from p_clave) then
    raise exception 'Lo leído de ERP10 no es el documento %.', p_clave using errcode = '22023';
  end if;
  if (p_datos is null and p_no is null) <> (v_c.tipo = 'borrado') or (p_datos is not null and p_no is not null) then return jsonb_build_object('estado', 'espera', 'motivo', null); end if;
  select * into v_e from public.journal_entry j where j.company_id = p_company and j.external_program = 'ERP10' and j.external_year = split_part(p_clave, '|', 1)
     and btrim(j.external_series) = split_part(p_clave, '|', 2) and j.external_number = split_part(p_clave, '|', 3) and j.status = 'validado' for update;
  if v_e.id is null and v_c.tipo = 'nuevo' then return public._conta_erp10_cambio_meter(v_c, p_datos, p_no); end if;
  if v_e.id is null or v_c.tipo = 'nuevo' then
    update public.conta_erp10_cambio set estado = 'resuelto', motivo = null, pedido_en = null where company_id = p_company and clave = p_clave;
    return jsonb_build_object('estado', 'resuelto', 'motivo', null);
  end if;
  -- Los de detrás se vuelven a encadenar uno a uno: con demasiados no cabe en una llamada (8 s) y pararía a quien esté contabilizando.
  if p_no is null and (select count(*) from public.journal_entry e where e.company_id = p_company and e.chain_seq > v_e.chain_seq) > 3000 then
    p_no := 'Hay más de 3.000 asientos contabilizados después: hay que cambiarlo a mano.';
  end if;
  -- Al borrarlo, los de detrás de su serie bajan un número: si alguno es de un mes que no se toca, tampoco este (salvo con ese sí).
  if p_no is null and p_datos is null and not v_permiso and exists (
    select 1 from (select distinct e.entry_date from public.journal_entry e where e.company_id = p_company and e.fiscal_year_id = v_e.fiscal_year_id and e.series = v_e.series and e.number > v_e.number) q
     where public._conta_erp10_cambio_fecha_cerrada(p_company, q.entry_date) is not null) then
    p_no := 'Si se borra, cambia de número algún asiento de un mes cerrado o presentado: hay que decidirlo a mano.';
  end if;
  -- Una factura traída que no está enlazada a su asiento se quedaría en Sumied sin él.
  if p_no is null and p_datos is null and v_e.source_type = 'migrated' and exists (
    select 1 from (select sum(l.credit - l.debit) filter (where a.code ~ '^4[01]') as recibida, sum(l.debit - l.credit) filter (where a.code ~ '^4[34]') as emitida
                     from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_e.id) t
     where (t.recibida > 0 and not exists (select 1 from public.supplier_invoice s where s.journal_entry_id = v_e.id)
            and exists (select 1 from public.supplier_invoice s where s.company_id = p_company and s.source = 'traida' and s.journal_entry_id is null and s.grand_total = t.recibida))
        or (t.emitida > 0 and not exists (select 1 from public.customer_invoice c where c.entry_id = v_e.id)
            and exists (select 1 from public.customer_invoice c where c.company_id = p_company and c.origin = 'traida' and c.entry_id is null and c.total = t.emitida))) then
    p_no := 'Su factura está en Sumied sin enlazar a este asiento, y se quedaría suelta: hay que enlazarla antes.';
  end if;
  v_motivo := coalesce(p_no, case when v_permiso then public._conta_erp10_cambio_enganche(p_company, v_e.id, v_e.entry_date, v_fecha)
                                    else public._conta_erp10_cambio_por_que(p_company, v_e.id, false, false, v_e.entry_date, v_fecha) end,
                            case when v_permiso then public._conta_erp10_cambio_iva_cerrado(p_company, v_e.id, v_e.entry_date, v_fecha, p_datos) end);
  if v_motivo is null then
    begin
      v_antes := public._conta_erp10_cambio_copia(v_e.id);
      select * into v_rec from public.supplier_invoice s where s.journal_entry_id = v_e.id;
      select * into v_emi from public.customer_invoice c where c.entry_id = v_e.id;
      v_con_factura := v_rec.id is not null or v_emi.id is not null;
      v_pagado := coalesce(v_rec.grand_total - coalesce(v_rec.import_pending, v_rec.grand_total), v_emi.total - coalesce(v_emi.import_pending, v_emi.total), 0);
      if not v_con_factura then perform public._conta_traida_sola_descasar(p_company, v_e.id); end if;

      -- Solo en esta transacción, sin los candados de «inalterable» (como al modificar un asiento, K12 y X26).
      set constraints public.trg_journal_entry_valida_con_pdf immediate;
      alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
      alter table public.journal_line disable trigger trg_journal_line_inalterable;
      alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
      delete from public.vat_book_entry where entry_id = v_e.id;

      if p_datos is null then
        delete from public.supplier_invoice where id = v_rec.id;
        delete from public.customer_invoice where id = v_emi.id;
        delete from public.journal_entry_document where entry_id = v_e.id;
        delete from public.journal_entry where id = v_e.id;   -- sus líneas, en cascada
        -- Su serie, seguida: los de detrás bajan uno.
        for r in select e.id from public.journal_entry e where e.company_id = p_company and e.fiscal_year_id = v_e.fiscal_year_id and e.series = v_e.series and e.number > v_e.number order by e.number loop
          update public.journal_entry set number = number - 1 where id = r.id;
        end loop;
      else
        -- El de antes, apartado un momento, para que el nuevo entre por el camino de siempre sin chocar con él.
        update public.journal_entry set external_number = external_number || '~' where id = v_e.id;
        update public.supplier_invoice set invoice_number = '~' || id where id = v_rec.id;
        update public.customer_invoice set number = number + 1000000000 where id = v_emi.id;
        alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
        alter table public.journal_line enable trigger trg_journal_line_inalterable;
        alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
        perform set_config('folvy.erp10_con_permiso', case when v_permiso then p_company::text else '' end, true);
        v_r := public._conta_traer_lo_nuevo(p_company, v_fecha, v_fecha, p_datos, 'Sumied (cambio en ERP10)', true);
        perform set_config('folvy.erp10_con_permiso', '', true);
        select * into v_n from public.journal_entry j where j.import_run_id = (v_r->>'carga')::uuid;
        if v_n.id is null then raise exception 'ERP10 no ha dado el asiento entero.' using errcode = '23514'; end if;
        select * into v_rec2 from public.supplier_invoice s where s.journal_entry_id = v_n.id;
        select * into v_emi2 from public.customer_invoice c where c.entry_id = v_n.id;
        if v_pagado > 0 and ((v_rec2.id is null and v_emi2.id is null) or v_rec2.supplier_id is distinct from v_rec.supplier_id or v_emi2.party_id is distinct from v_emi.party_id
                             or v_pagado > coalesce(v_rec2.grand_total, v_emi2.total)) then
          raise exception 'Su factura ya tenía % pagados y no encajan con lo que dice ahora ERP10.', public._conta_traer_euros(round(v_pagado * 100)) using errcode = '23514';
        end if;

        set constraints public.trg_journal_entry_valida_con_pdf immediate;
        alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
        alter table public.journal_line disable trigger trg_journal_line_inalterable;
        alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
        -- La factura: la misma ficha, con lo de ERP10.
        if v_rec.id is not null and v_rec2.id is not null then
          delete from public.supplier_invoice_tax where supplier_invoice_id = v_rec.id;
          update public.supplier_invoice_tax set supplier_invoice_id = v_rec.id where supplier_invoice_id = v_rec2.id;
          delete from public.supplier_invoice where id = v_rec2.id;
          update public.supplier_invoice s set supplier_id = v_rec2.supplier_id, invoice_number = v_rec2.invoice_number, invoice_date = v_rec2.invoice_date, tax_base_total = v_rec2.tax_base_total,
                 tax_total = v_rec2.tax_total, grand_total = v_rec2.grand_total, withholding_rate_id = v_rec2.withholding_rate_id, withholding_amount = v_rec2.withholding_amount, withholding_base = v_rec2.withholding_base,
                 issuer_name = v_rec2.issuer_name, issuer_tax_id = v_rec2.issuer_tax_id, import_pending = v_rec2.grand_total - v_pagado,
                 status = case when v_rec2.grand_total - v_pagado = 0 then 'pagada' when s.status = 'pagada' then 'aprobada' else s.status end
           where s.id = v_rec.id;
        else
          delete from public.supplier_invoice where id = v_rec.id;
          update public.supplier_invoice set journal_entry_id = v_e.id where id = v_rec2.id;
        end if;
        if v_emi.id is not null and v_emi2.id is not null then
          delete from public.customer_invoice where id = v_emi2.id;
          update public.customer_invoice set series_code = v_emi2.series_code, fiscal_year = v_emi2.fiscal_year, number = v_emi2.number, number_text = v_emi2.number_text, issue_date = v_emi2.issue_date,
                 party_id = v_emi2.party_id, customer = v_emi2.customer, base = v_emi2.base, tax = v_emi2.tax, withholding_amount = v_emi2.withholding_amount, total = v_emi2.total, import_pending = v_emi2.total - v_pagado
           where id = v_emi.id;
        else
          delete from public.customer_invoice where id = v_emi.id;
          update public.customer_invoice set entry_id = v_e.id where id = v_emi2.id;
        end if;
        -- El asiento: el mismo, con las líneas y el IVA del recién traído, que se va.
        delete from public.journal_line where entry_id = v_e.id;
        update public.journal_line set entry_id = v_e.id where entry_id = v_n.id;
        update public.vat_book_entry set entry_id = v_e.id where entry_id = v_n.id;
        delete from public.journal_entry where id = v_n.id;
        update public.journal_entry set external_number = v_n.external_number, entry_date = v_n.entry_date, concept = v_n.concept, party_id = v_n.party_id, document_ref = v_n.document_ref, document_date = v_n.document_date where id = v_e.id;
      end if;
      perform public._conta_erp10_cambio_encadenar(p_company, v_e.chain_seq);
      alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
      alter table public.journal_line enable trigger trg_journal_line_inalterable;
      alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
      set constraints public.trg_journal_entry_valida_con_pdf deferred;
      if p_datos is not null and v_pagado = 0 then perform public._conta_traida_sola_casar(p_company, v_e.id); end if;
      -- La cadena, del eslabón de antes al último (la entera la mira su vigía: aquí no cabría en los 8 s).
      if exists (select 1 from (select e.chain_seq, e.prev_hash, e.hash, e.id, lag(e.hash) over w as suya, lag(e.chain_seq) over w as seq
                                  from public.journal_entry e where e.company_id = p_company and e.chain_seq >= v_e.chain_seq - 1 window w as (order by e.chain_seq)) q
                  where q.seq is not null and (q.prev_hash is distinct from q.suya or q.chain_seq <> q.seq + 1)) then
        raise exception 'La cadena de huellas de la empresa no cuadra.' using errcode = '23514';
      end if;

      v_despues := case when p_datos is not null then public._conta_erp10_cambio_copia(v_e.id) end;
      insert into public.conta_erp10_cambio_hecho (company_id, account_id, clave, tipo, fecha, numero, que, importe_antes, importe_despues, antes, despues, pedido_por)
      values (p_company, v_c.account_id, p_clave, v_c.tipo, coalesce(v_fecha, v_e.entry_date), v_c.numero, v_c.que, v_c.importe_sumied,
              case when p_datos is not null then (select coalesce(sum(greatest(q.n, 0)), 0) from (select sum(l.debit - l.credit) as n from public.journal_line l where l.entry_id = v_e.id group by l.company_account_id) q) end,
              v_antes, v_despues, v_c.pedido_por);
      -- Lo apartado de esa empresa puede entrar ya: quizá solo le habían cambiado el número.
      if p_datos is null then
        update public.conta_erp10_traida_sola_doc set estado = 'resuelto', motivo = null, retenido_en = null where company_id = p_company and clave = p_clave;
        update public.conta_erp10_traida_sola_doc set mirado_en = null where company_id = p_company and estado = 'retenido';
      end if;
    exception when sqlstate '23514' or sqlstate 'P0001' or sqlstate '23505' or sqlstate '22023' or sqlstate '23503' or sqlstate '23001' or sqlstate '42501' then
      v_motivo := left(regexp_replace(sqlerrm, '^No se ha traído nada: |: no se ha traído nada\.$', '', 'g'), 300);
      if sqlstate in ('23503', '23001') then v_motivo := 'En Sumied tiene algo enganchado que no deja cambiarlo solo.'; end if;
    end;
  end if;
  update public.conta_erp10_cambio set mirado_en = now(), estado = case when v_motivo is null then 'igualado' else 'consultar' end, motivo = v_motivo,
         igualado_en = case when v_motivo is null then now() end, consultado_en = case when v_motivo is not null then coalesce(consultado_en, now()) end,
         frenado = false, pedido_en = null
   where company_id = p_company and clave = p_clave;
  return jsonb_build_object('estado', case when v_motivo is null then 'igualado' else 'consultar' end, 'motivo', v_motivo);
end $$;

-- ── 4 · Verlo y decidir ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cambios_ver(p_company uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare v_c public.company;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'traida', exists (select 1 from public._conta_erp10_traida_sola_vivas() t where t.company_id = p_company),
    'encendida', exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company),
    'consultar', coalesce((select jsonb_agg(jsonb_build_object('clave', c.clave, 'tipo', c.tipo, 'fecha', c.fecha, 'numero', c.numero, 'que', c.que, 'importe_sumied', c.importe_sumied, 'importe_erp10', c.importe_erp10,
                                                               'motivo', c.motivo, 'se_puede', c.se_puede, 'con_permiso', public._conta_erp10_cambio_con_permiso(c), 'pedido', c.pedido_en is not null) order by c.fecha desc, c.clave)
                             from public.conta_erp10_cambio c where c.company_id = p_company and c.estado = 'consultar' and not c.buscar), '[]'::jsonb),
    -- Lo que se iguala sin preguntar (o se igualaría, si solo se mira), uno a uno.
    'esperan', coalesce((select jsonb_agg(jsonb_build_object('clave', c.clave, 'tipo', c.tipo, 'fecha', c.fecha, 'numero', c.numero, 'que', c.que, 'importe_sumied', c.importe_sumied, 'importe_erp10', c.importe_erp10)
                                          order by c.fecha desc, c.clave)
                           from public.conta_erp10_cambio c where c.company_id = p_company and c.estado = 'visto' and not c.buscar), '[]'::jsonb),
    'igualados', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'tipo', h.tipo, 'fecha', h.fecha, 'numero', h.numero, 'que', h.que, 'importe_antes', h.importe_antes, 'importe_despues', h.importe_despues, 'hecho_en', h.hecho_en) order by h.hecho_en desc)
                             from public.conta_erp10_cambio_hecho h where h.company_id = p_company and h.hecho_en > now() - interval '30 days'), '[]'::jsonb));
end $$;

create or replace function public.conta_erp10_cambio_decidir(p_company uuid, p_clave text, p_que text, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.company; v public.conta_erp10_cambio; v_quien text;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta decide qué se hace con un cambio de ERP10.' using errcode = '42501'; end if;
  select * into v from public.conta_erp10_cambio where company_id = p_company and clave = p_clave for update;
  if v.company_id is null or v.estado <> 'consultar' then raise exception 'Ese cambio ya no está pendiente: recarga la página.' using errcode = 'P0002'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  if p_que = 'dejar' then
    update public.conta_erp10_cambio set estado = 'aceptado', pedido_en = now(), pedido_por = v_quien where company_id = p_company and clave = p_clave;
    return jsonb_build_object('texto', format('El %s se queda como está en Sumied. Si vuelve a cambiar en ERP10, se dirá otra vez.', v.numero));
  elsif p_que = 'igualar' then
    if not v.se_puede and not public._conta_erp10_cambio_con_permiso(v) then raise exception '% No se iguala desde aquí.', v.motivo using errcode = '23514'; end if;
    if not exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company) then
      raise exception 'Sumied solo mira los cambios de ERP10 en esta empresa: enciende antes que los iguale.' using errcode = '23514';
    end if;
    update public.conta_erp10_cambio set pedido_en = now(), pedido_por = v_quien, con_permiso = not v.se_puede where company_id = p_company and clave = p_clave;
    return jsonb_build_object('texto', format('El %s se queda como en ERP10 en la próxima vuelta, en menos de veinte minutos.', v.numero));
  end if;
  raise exception 'Falta qué se hace: igualar o dejar.' using errcode = '22023';
end $$;

do $$
declare f text;
begin
  foreach f in array array['_conta_erp10_cambio_enganche(uuid, uuid, date, date)', '_conta_erp10_cambio_iva_cerrado(uuid, uuid, date, date, jsonb)', '_conta_erp10_cambio_con_permiso(public.conta_erp10_cambio)', '_conta_erp10_cambio_meter(public.conta_erp10_cambio, jsonb, text)',
    '_conta_erp10_cambio_por_que(uuid, uuid, boolean, boolean, date, date)', 'conta_erp10_cambios_pendientes(uuid, boolean)', 'conta_erp10_cambio_igualar(uuid, text, jsonb, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['conta_erp10_cambios_ver(uuid)', 'conta_erp10_cambio_decidir(uuid, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
