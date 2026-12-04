-- supabase/migrations/20261210T0100_a22_banco_sin_justificante.sql
-- cambia: public.conta_banco_justificantes_datos(uuid,date,date) · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificante_no_lleva(uuid,text,text,text) · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificante_deshacer(uuid) · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificante_regla_poner(uuid,text,text,boolean,text) · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificante_tarea_poner(uuid,text,text,boolean,text) · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificante_correo_poner(uuid,text,text) · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificante_parte_guardar(uuid,date,jsonb) · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificantes_empresas() · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
-- cambia: public.conta_justificantes_despertar() · prueba: supabase/staging/sql/20261210_a22_banco_sin_justificante_prueba.sql
--
-- A22 · «Banco sin justificante», cada día, con su tarea en Bitrix24 (encargo del 04/12; diseño en
-- claude/propuesta_banco_sin_soporte_bitrix_04-12.md). Objetivo de Julio: contabilizar al día, sin fallos ni despistes.
-- Se parte del banco: cada movimiento tiene que tener su factura o un documento que lo justifique. Genérico por empresa.
--
-- Lo que hace la base (lo demás —en qué estado queda cada movimiento, el IVA en riesgo, los fijos y el parte de
-- Bitrix24— lo decide el código puro, supabase/functions/_shared/justificantes/, el mismo en la pantalla y de noche):
--   · conta_banco_justificantes_datos(empresa, desde, hasta): de una vez, lo que hace falta para decidir: los movimientos
--     del periodo (sin los de antes del día de inicio), lo casado, los apuntes del banco (57…) con sus contrapartidas, las
--     facturas recibidas y emitidas que pueden casar POR IMPORTE (la base ya filtra por importe: así cabe en 8 s), lo
--     recibido sin contabilizar, el historial para el IVA y los fijos, las decisiones, las reglas y la tarea.
--   · «No lleva factura», a mano y con su motivo (conta_justificante_no_lleva / _deshacer), y la regla para la próxima vez
--     (conta_justificante_regla_poner). Ningún asiento se crea: solo se apunta la decisión.
--   · La tarea de Bitrix24 por empresa (conta_justificante_tarea): responsable e interruptor propio, APAGADO de serie.
--     Encenderlo, solo un administrador de la plataforma (Julio). Además hace falta «Actualizar Bitrix24» encendido.
--   · El parte del día (conta_justificante_parte): lo que se escribiría en Bitrix24 (el ensayo) o lo que se escribió.
--   · Cada mañana (cron conta-justificantes-despertar, 05:35 UTC, después de la lectura del banco de las 05:02):
--     llama a la función conta-banco-justificantes, que prepara el parte de cada empresa con tarea.
--   · La dirección de facturas de cada empresa (conta_justificante_tarea.correo_facturas, conta_justificante_correo_poner):
--     a la que el borrador de «Pedir la factura» pide al proveedor que la envíe.
-- Solo añade: cuatro tablas nuevas, nueve funciones nuevas y un cron. Nada en el camino del pedido. La primera empresa,
-- QBO INTEGRITY (respuestas de Julio, 04/12): su tarea, apagada, con Julio Colon (usuario 2736 de su Bitrix24) de
-- responsable; su dirección de facturas, contacto@asesoriaqbo.es; y sus dos reglas de anticipos que no llevan factura.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261210T0100_a22_banco_sin_justificante.down.sql

-- 1 · Las tablas -------------------------------------------------------------------------------------------------------
create table if not exists public.conta_justificante_decision (
  movement_id uuid primary key references public.bank_movement(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  motivo text not null check (char_length(btrim(motivo)) between 2 and 200),
  quien text not null,
  el timestamptz not null default now()
);
comment on table public.conta_justificante_decision is
  'A22 · «No lleva factura», dicho a mano para un movimiento del banco, con su motivo. No crea asientos. Se quita con conta_justificante_deshacer.';
create index if not exists conta_justificante_decision_empresa on public.conta_justificante_decision (company_id);

create table if not exists public.conta_justificante_regla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  contiene text not null check (char_length(btrim(contiene)) between 3 and 80),
  motivo text not null check (char_length(btrim(motivo)) between 2 and 200),
  activa boolean not null default true,
  quien text,
  el timestamptz not null default now(),
  unique (company_id, contiene)
);
comment on table public.conta_justificante_regla is
  'A22 · Las reglas de «no lleva factura» de una empresa: si el concepto del banco contiene «contiene», no lleva factura por «motivo». Con activa = false apaga la regla de serie del mismo texto (_shared/justificantes/reglas.ts).';

create table if not exists public.conta_justificante_tarea (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  responsable_id text check (responsable_id is null or responsable_id ~ '^[0-9]{1,12}$'),
  responsable_nombre text,
  encendido boolean not null default false,
  encendido_por text,
  encendido_at timestamptz,
  bitrix_tarea_id text,
  cambiado_por text,
  cambiado_at timestamptz not null default now()
);
alter table public.conta_justificante_tarea add column if not exists correo_facturas text
  check (correo_facturas is null or correo_facturas ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$');
comment on column public.conta_justificante_tarea.correo_facturas is
  'A22 · La dirección de facturas de la empresa: el borrador de «Pedir la factura» pide al proveedor que la envíe aquí.';
comment on table public.conta_justificante_tarea is
  'A22 · La tarea fija «Banco: movimientos sin justificante» de una empresa en Bitrix24: responsable (su número de usuario) e interruptor propio, APAGADO de serie. Lo enciende solo un administrador de la plataforma; además hace falta «Actualizar Bitrix24» (conta_crm.actualizar). Apagado, el parte de cada día se guarda como ensayo y no se llama a Bitrix24.';

create table if not exists public.conta_justificante_parte (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  dia date not null,
  hecho_at timestamptz not null default now(),
  resumen jsonb not null,
  pendientes jsonb not null,
  comentario text not null,
  llamadas jsonb not null,
  escrito boolean not null default false,
  porque text,
  checklist jsonb,
  unique (company_id, dia)
);
comment on table public.conta_justificante_parte is
  'A22 · El parte de cada mañana: los pendientes (un punto por movimiento), el comentario del día y las llamadas a Bitrix24 tal cual. escrito = false: es el ensayo (y porque dice por qué no se escribió). checklist: movimiento → punto de la lista en Bitrix24, cuando se escribe.';

alter table public.conta_justificante_decision enable row level security;
alter table public.conta_justificante_regla enable row level security;
alter table public.conta_justificante_tarea enable row level security;
alter table public.conta_justificante_parte enable row level security;
revoke all on public.conta_justificante_decision from public, anon, authenticated;
revoke all on public.conta_justificante_regla from public, anon, authenticated;
revoke all on public.conta_justificante_tarea from public, anon, authenticated;
revoke all on public.conta_justificante_parte from public, anon, authenticated;

-- 2 · Lo que hace falta para decidir, de una vez ---------------------------------------------------------------------------
create or replace function public.conta_banco_justificantes_datos(p_company uuid, p_desde date default null, p_hasta date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_c public.company;
  v_inicio date;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_desde date;
  v_hasta date;
  v_salidas numeric[];
  v_entradas numeric[];
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not (public.belongs_to_account(v_c.account_id) or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_inicio := public.conta_dia_de_inicio(p_company);
  v_hasta := coalesce(p_hasta, v_hoy);
  -- De serie: desde el día de inicio, y como mucho los cuatro últimos meses (lo de antes ya lo ha visto alguien).
  v_desde := coalesce(p_desde, greatest(coalesce(v_inicio, date '2000-01-01'), (date_trunc('month', v_hasta) - interval '3 months')::date));
  if v_inicio is not null and v_desde < v_inicio then v_desde := v_inicio; end if;
  if v_hasta < v_desde then raise exception 'Las fechas no cuadran: hasta es antes que desde.' using errcode = '22023'; end if;

  select coalesce(array_agg(distinct round(-m.amount, 2)) filter (where m.amount < 0), '{}'),
         coalesce(array_agg(distinct round(m.amount, 2)) filter (where m.amount > 0), '{}')
    into v_salidas, v_entradas
    from public.bank_movement m
   where m.company_id = p_company and m.op_date between v_desde and v_hasta and not coalesce(m.before_cutover, false);

  return jsonb_build_object(
    'empresa', jsonb_build_object('id', v_c.id, 'nombre', coalesce(nullif(btrim(v_c.trade_name), ''), v_c.legal_name), 'inicio', v_inicio,
                                  'correo', (select t.correo_facturas from public.conta_justificante_tarea t where t.company_id = p_company)),
    'desde', v_desde, 'hasta', v_hasta, 'hoy', v_hoy,
    'movimientos', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'banco', m.treasury_account_id, 'banco_nombre', coalesce(t.short_name, t.name),
               'fecha', m.op_date, 'importe', m.amount, 'concepto', coalesce(nullif(btrim(m.clean_concept), ''), m.bank_concept, ''),
               'contraparte', m.counterparty, 'estado', m.status, 'ignorado', m.ignored_reason, 'creado', m.created_at)
             order by m.op_date, m.position nulls last, m.created_at)
        from public.bank_movement m left join public.treasury_account t on t.id = m.treasury_account_id
       where m.company_id = p_company and m.op_date between v_desde and v_hasta and not coalesce(m.before_cutover, false)), '[]'::jsonb),
    -- Lo casado en Bancos (vivo), con qué.
    'casados', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object('mov', b.movement_id, 'tipo', b.kind, 'asiento', b.journal_entry_id,
                 'recibida', bool_or(i.supplier_invoice_id is not null), 'emitida', bool_or(i.customer_invoice_id is not null),
                 'liquidacion', bool_or(i.channel_settlement_id is not null), 'otro_mov', bool_or(i.other_movement_id is not null),
                 'impuesto', bool_or(i.tax_return_id is not null),
                 'cuentas', (select coalesce(jsonb_agg(distinct ca.code), '[]'::jsonb) from public.journal_line l
                               join public.company_account ca on ca.id = l.company_account_id
                              where l.entry_id = b.journal_entry_id and ca.code not like '57%')) x
          from public.bank_match b left join public.bank_match_item i on i.match_id = b.id
         where b.company_id = p_company and b.status = 'vivo'
           and b.movement_id in (select m.id from public.bank_movement m where m.company_id = p_company and m.op_date between v_desde and v_hasta)
         group by b.movement_id, b.kind, b.journal_entry_id) q), '[]'::jsonb),
    -- Los apuntes del banco (cuentas 57…) ya contabilizados alrededor del periodo: cada línea, con las contrapartidas de su asiento.
    'apuntes', coalesce((
      select jsonb_agg(jsonb_build_object('asiento', j.id, 'fecha', j.entry_date, 'importe', l.debit - l.credit, 'concepto', coalesce(l.concept, j.concept),
               'cuentas', (select coalesce(jsonb_agg(distinct ca2.code), '[]'::jsonb) from public.journal_line l2
                             join public.company_account ca2 on ca2.id = l2.company_account_id
                            where l2.entry_id = j.id and ca2.code not like '57%'),
               'factura', exists (select 1 from public.supplier_invoice s where s.journal_entry_id = j.id or s.payment_entry_id = j.id)
                       or exists (select 1 from public.customer_invoice c where c.entry_id = j.id))
             order by j.entry_date)
        from public.journal_entry j
        join public.journal_line l on l.entry_id = j.id
        join public.company_account ca on ca.id = l.company_account_id
       where j.company_id = p_company and j.entry_date between v_desde - 5 and v_hasta + 5 and j.voided_at is null
         and (j.status = 'validado' or (j.external_program is not null and j.status = 'borrador'))
         and ca.code like '57%' and l.debit - l.credit <> 0
         and (round(l.credit, 2) = any(v_salidas) or round(l.debit, 2) = any(v_entradas))), '[]'::jsonb),
    -- Facturas recibidas que pueden casar por importe (el total, o el total menos la retención).
    'recibidas', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'fecha', s.invoice_date, 'total', s.grand_total,
               'retencion', coalesce(s.withholding_amount, 0), 'nombre', coalesce(nullif(btrim(s.issuer_name), ''), p.name, ''),
               'numero', s.invoice_number, 'estado', s.status, 'contabilizada', s.journal_entry_id is not null or s.source = 'traida',
               'pagada', s.paid_at is not null or s.status = 'pagada'))
        from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
       where s.company_id = p_company and s.status not in ('descartada', 'anulada') and s.discarded_at is null
         and s.invoice_date between v_desde - 60 and v_hasta + 7
         and (round(s.grand_total, 2) = any(v_salidas) or round(s.grand_total - coalesce(s.withholding_amount, 0), 2) = any(v_salidas))), '[]'::jsonb),
    -- Facturas emitidas que pueden casar por importe.
    'emitidas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'fecha', c.issue_date, 'total', c.total, 'retencion', coalesce(c.withholding_amount, 0),
               'nombre', coalesce(c.customer->>'nombre', ''), 'numero', c.number_text, 'contabilizada', c.entry_id is not null))
        from public.customer_invoice c
       where c.company_id = p_company and c.status = 'emitida' and c.issue_date between v_desde - 60 and v_hasta
         and (round(c.total, 2) = any(v_entradas) or round(c.total - coalesce(c.withholding_amount, 0), 2) = any(v_entradas))), '[]'::jsonb),
    -- Lo recibido y sin contabilizar: facturas que no son de la carga y sin asiento, y lo del correo que no se ha podido leer.
    'documentos', coalesce((
      select jsonb_agg(d order by d->>'llego') from (
        select jsonb_build_object('id', s.id, 'tipo', 'factura', 'llego', s.created_at, 'fecha', s.invoice_date, 'importe', s.grand_total,
                 'nombre', coalesce(nullif(btrim(s.issuer_name), ''), p.name, 'Sin nombre'), 'estado', s.status) d
          from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
         where s.company_id = p_company and s.journal_entry_id is null and coalesce(s.source, '') <> 'traida'
           and s.status not in ('descartada', 'anulada') and s.discarded_at is null
        union all
        select jsonb_build_object('id', i.id, 'tipo', 'correo', 'llego', i.created_at, 'fecha', null, 'importe', null,
                 'nombre', coalesce(nullif(btrim(i.file_name), ''), nullif(btrim(i.email_subject), ''), 'Documento sin nombre'), 'estado', i.status)
          from public.document_inbox i
         where i.company_id = p_company and i.supplier_invoice_id is null
           and i.status not in ('factura', 'descartado', 'repetida', 'no_es_factura')) q), '[]'::jsonb),
    -- El historial: qué IVA lleva cada proveedor (año y medio) y su correo.
    'proveedores', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', h.nombre, 'base', h.base, 'iva', h.iva, 'facturas', h.n, 'correo', h.correo))
        from (
          select coalesce(nullif(btrim(s.issuer_name), ''), p.name) nombre, sum(s.tax_base_total) base, sum(s.tax_total) iva, count(*) n,
                 max(p.email) correo
            from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
           where s.company_id = p_company and s.status not in ('descartada', 'anulada') and s.discarded_at is null
             and s.invoice_date >= v_hasta - 540
           group by 1) h
       where h.nombre is not null), '[]'::jsonb),
    -- Lo facturado por cada proveedor en el mes de hoy y el de antes (para los fijos: ¿ha llegado la factura del mes?).
    'recientes', coalesce((
      select jsonb_agg(jsonb_build_object('n', h.nombre, 'm', h.mes, 't', h.total))
        from (
          select coalesce(nullif(btrim(s.issuer_name), ''), p.name) nombre, to_char(s.invoice_date, 'YYYY-MM') mes, sum(s.grand_total) total
            from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
           where s.company_id = p_company and s.status not in ('descartada', 'anulada') and s.discarded_at is null
             and s.invoice_date >= (date_trunc('month', v_hasta) - interval '1 month')::date
           group by 1, 2) h
       where h.nombre is not null), '[]'::jsonb),
    -- Los cargos del banco de los seis meses de antes (también los de antes del día de inicio): los fijos.
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('f', m.op_date, 'i', m.amount, 'c', coalesce(nullif(btrim(m.clean_concept), ''), m.bank_concept, '')) order by m.op_date)
        from public.bank_movement m
       where m.company_id = p_company and m.amount < 0
         and m.op_date between (date_trunc('month', v_hasta) - interval '6 months')::date and v_hasta), '[]'::jsonb),
    'decisiones', coalesce((
      select jsonb_agg(jsonb_build_object('mov', d.movement_id, 'motivo', d.motivo, 'quien', d.quien, 'el', d.el))
        from public.conta_justificante_decision d where d.company_id = p_company), '[]'::jsonb),
    'reglas', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'contiene', r.contiene, 'motivo', r.motivo, 'activa', r.activa, 'quien', r.quien, 'el', r.el) order by r.el)
        from public.conta_justificante_regla r where r.company_id = p_company), '[]'::jsonb),
    'tarea', (
      select jsonb_build_object('responsable_id', t.responsable_id, 'responsable_nombre', t.responsable_nombre, 'encendido', t.encendido,
               'encendido_por', t.encendido_por, 'encendido_at', t.encendido_at, 'bitrix_tarea_id', t.bitrix_tarea_id,
               'actualizar_bitrix', coalesce((select c.actualizar from public.conta_crm c where c.account_id = v_c.account_id and c.crm = 'bitrix24'), false),
               'puede_encender', public._conta_es_admin_plataforma(), 'correo_facturas', t.correo_facturas)
        from public.conta_justificante_tarea t where t.company_id = p_company),
    -- El último parte de antes de hoy (con él se sabe qué es nuevo y qué se ha resuelto).
    'ultimo_parte', (
      select jsonb_build_object('dia', p.dia, 'hecho_at', p.hecho_at, 'pendientes', p.pendientes, 'comentario', p.comentario,
               'escrito', p.escrito, 'porque', p.porque, 'checklist', p.checklist)
        from public.conta_justificante_parte p where p.company_id = p_company and p.dia < v_hoy order by p.dia desc limit 1),
    'hoy_escrito', exists (select 1 from public.conta_justificante_parte p where p.company_id = p_company and p.dia = v_hoy and p.escrito)
  );
end $$;
revoke all on function public.conta_banco_justificantes_datos(uuid, date, date) from public, anon;
grant execute on function public.conta_banco_justificantes_datos(uuid, date, date) to authenticated, service_role;
comment on function public.conta_banco_justificantes_datos(uuid, date, date) is
  'A22 · Lo que hace falta para decidir si cada movimiento del banco tiene justificante (lo decide _shared/justificantes/clasificar.ts). Solo lee.';

-- 3 · «No lleva factura», a mano ------------------------------------------------------------------------------------------
create or replace function public.conta_justificante_no_lleva(p_movement uuid, p_motivo text, p_regla text default null, p_quien text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_m public.bank_movement;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_regla text := nullif(upper(btrim(coalesce(p_regla, ''))), '');
  v_quien text := coalesce(nullif(btrim(p_quien), ''), 'una persona de la cuenta');
begin
  select * into v_m from public.bank_movement where id = p_movement;
  if v_m.id is null or not public.belongs_to_account(v_m.account_id) then
    raise exception 'Ese movimiento no está.' using errcode = 'P0002';
  end if;
  if char_length(v_motivo) < 2 then raise exception 'Elige por qué no lleva factura.' using errcode = '22023'; end if;
  if char_length(v_motivo) > 200 then raise exception 'El motivo es demasiado largo (200 letras como mucho).' using errcode = '22023'; end if;
  if v_regla is not null and (char_length(v_regla) < 3 or char_length(v_regla) > 80) then
    raise exception 'El texto de la regla tiene que tener entre 3 y 80 letras.' using errcode = '22023';
  end if;
  insert into public.conta_justificante_decision (movement_id, account_id, company_id, motivo, quien)
  values (v_m.id, v_m.account_id, v_m.company_id, v_motivo, v_quien)
  on conflict (movement_id) do update set motivo = excluded.motivo, quien = excluded.quien, el = now();
  if v_regla is not null then
    insert into public.conta_justificante_regla (account_id, company_id, contiene, motivo, activa, quien)
    values (v_m.account_id, v_m.company_id, v_regla, v_motivo, true, v_quien)
    on conflict (company_id, contiene) do update set motivo = excluded.motivo, activa = true, quien = excluded.quien, el = now();
  end if;
  return jsonb_build_object('frase',
    'Apuntado: el movimiento del ' || to_char(v_m.op_date, 'DD/MM/YYYY') || ' no lleva factura (' || v_motivo || ').'
    || case when v_regla is not null then ' Y a partir de ahora, todo lo que diga «' || v_regla || '», tampoco.' else '' end
    || ' No se ha creado ningún asiento.');
end $$;
revoke all on function public.conta_justificante_no_lleva(uuid, text, text, text) from public, anon;
grant execute on function public.conta_justificante_no_lleva(uuid, text, text, text) to authenticated;

create or replace function public.conta_justificante_deshacer(p_movement uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_d public.conta_justificante_decision;
begin
  select * into v_d from public.conta_justificante_decision where movement_id = p_movement;
  if v_d.movement_id is null or not public.belongs_to_account(v_d.account_id) then
    raise exception 'Ese movimiento no tiene apuntado «no lleva factura».' using errcode = 'P0002';
  end if;
  delete from public.conta_justificante_decision where movement_id = p_movement;
  return jsonb_build_object('frase', 'Deshecho: el movimiento vuelve a buscar su justificante.');
end $$;
revoke all on function public.conta_justificante_deshacer(uuid) from public, anon;
grant execute on function public.conta_justificante_deshacer(uuid) to authenticated;

create or replace function public.conta_justificante_regla_poner(p_company uuid, p_contiene text, p_motivo text, p_activa boolean, p_quien text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_c public.company;
  v_contiene text := upper(btrim(coalesce(p_contiene, '')));
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.current_user_is_admin_or_manager_of(v_c.account_id) then
    raise exception 'Las reglas las cambia la administradora o la encargada de la cuenta.' using errcode = '42501';
  end if;
  if char_length(v_contiene) < 3 or char_length(v_contiene) > 80 then
    raise exception 'El texto que busca la regla tiene que tener entre 3 y 80 letras.' using errcode = '22023';
  end if;
  if char_length(v_motivo) < 2 or char_length(v_motivo) > 200 then raise exception 'Falta el motivo.' using errcode = '22023'; end if;
  insert into public.conta_justificante_regla (account_id, company_id, contiene, motivo, activa, quien)
  values (v_c.account_id, p_company, v_contiene, v_motivo, coalesce(p_activa, true), coalesce(nullif(btrim(p_quien), ''), 'una persona de la cuenta'))
  on conflict (company_id, contiene) do update set motivo = excluded.motivo, activa = excluded.activa, quien = excluded.quien, el = now();
  return jsonb_build_object('frase', case when coalesce(p_activa, true)
    then 'Regla guardada: lo que diga «' || v_contiene || '» no lleva factura (' || v_motivo || ').'
    else 'Regla apagada: lo que diga «' || v_contiene || '» vuelve a pedir su factura.' end);
end $$;
revoke all on function public.conta_justificante_regla_poner(uuid, text, text, boolean, text) from public, anon;
grant execute on function public.conta_justificante_regla_poner(uuid, text, text, boolean, text) to authenticated;

-- 4 · La tarea de Bitrix24 ------------------------------------------------------------------------------------------------
create or replace function public.conta_justificante_tarea_poner(p_company uuid, p_responsable_id text, p_responsable_nombre text, p_encender boolean, p_quien text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_c public.company;
  v_t public.conta_justificante_tarea;
  v_quien text := coalesce(nullif(btrim(p_quien), ''), 'una persona de la cuenta');
  v_id text := nullif(btrim(coalesce(p_responsable_id, '')), '');
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not (public.current_user_is_admin_or_manager_of(v_c.account_id) or public._conta_es_admin_plataforma()) then
    raise exception 'La tarea la cambia la administradora o la encargada de la cuenta.' using errcode = '42501';
  end if;
  if v_id is not null and v_id !~ '^[0-9]{1,12}$' then
    raise exception 'El responsable es su número de usuario de Bitrix24 (solo cifras).' using errcode = '22023';
  end if;
  if p_encender is true and not public._conta_es_admin_plataforma() then
    raise exception 'Solo Julio enciende la tarea en Bitrix24.' using errcode = '42501';
  end if;
  select * into v_t from public.conta_justificante_tarea where company_id = p_company for update;
  if p_encender is true and coalesce(v_id, v_t.responsable_id) is null then
    raise exception 'Antes de encenderla, elige el responsable en Bitrix24.' using errcode = '22023';
  end if;
  insert into public.conta_justificante_tarea (company_id, account_id, responsable_id, responsable_nombre, encendido, encendido_por, encendido_at, cambiado_por, cambiado_at)
  values (p_company, v_c.account_id, v_id, nullif(btrim(p_responsable_nombre), ''), coalesce(p_encender, false),
          case when p_encender is not null then v_quien end, case when p_encender is not null then now() end, v_quien, now())
  on conflict (company_id) do update set
    responsable_id = coalesce(v_id, conta_justificante_tarea.responsable_id),
    responsable_nombre = coalesce(nullif(btrim(p_responsable_nombre), ''), conta_justificante_tarea.responsable_nombre),
    encendido = coalesce(p_encender, conta_justificante_tarea.encendido),
    encendido_por = case when p_encender is not null then v_quien else conta_justificante_tarea.encendido_por end,
    encendido_at = case when p_encender is not null then now() else conta_justificante_tarea.encendido_at end,
    cambiado_por = v_quien, cambiado_at = now();
  select * into v_t from public.conta_justificante_tarea where company_id = p_company;
  return jsonb_build_object('encendido', v_t.encendido, 'frase',
    case when v_t.encendido then 'Encendida: cada mañana Sumied pone al día la tarea en Bitrix24 (si «Actualizar Bitrix24» también está encendido).'
         else 'Apagada: cada mañana Sumied prepara la tarea y la enseña aquí, sin escribir en Bitrix24.' end
    || case when v_t.responsable_id is null then ' Falta el responsable.' else ' Responsable: ' || coalesce(v_t.responsable_nombre, 'usuario ' || v_t.responsable_id) || '.' end);
end $$;
revoke all on function public.conta_justificante_tarea_poner(uuid, text, text, boolean, text) from public, anon;
grant execute on function public.conta_justificante_tarea_poner(uuid, text, text, boolean, text) to authenticated;

-- La dirección de facturas de la empresa (la administradora o la encargada; vacía, sin dirección).
create or replace function public.conta_justificante_correo_poner(p_company uuid, p_correo text, p_quien text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_c public.company;
  v_correo text := nullif(lower(btrim(coalesce(p_correo, ''))), '');
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not (public.current_user_is_admin_or_manager_of(v_c.account_id) or public._conta_es_admin_plataforma()) then
    raise exception 'La dirección de facturas la cambia la administradora o la encargada de la cuenta.' using errcode = '42501';
  end if;
  if v_correo is not null and v_correo !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    raise exception 'Esa dirección de correo no es válida.' using errcode = '22023';
  end if;
  insert into public.conta_justificante_tarea (company_id, account_id, correo_facturas, cambiado_por, cambiado_at)
  values (p_company, v_c.account_id, v_correo, coalesce(nullif(btrim(p_quien), ''), 'una persona de la cuenta'), now())
  on conflict (company_id) do update set correo_facturas = excluded.correo_facturas, cambiado_por = excluded.cambiado_por, cambiado_at = now();
  return jsonb_build_object('frase', case when v_correo is null then 'Sin dirección de facturas: el correo al proveedor no dirá adónde enviarla.'
    else 'Guardado: los proveedores enviarán las facturas a ' || v_correo || '.' end);
end $$;
revoke all on function public.conta_justificante_correo_poner(uuid, text, text) from public, anon;
grant execute on function public.conta_justificante_correo_poner(uuid, text, text) to authenticated;

-- 5 · Para el servidor: las empresas con tarea y el parte del día --------------------------------------------------------
create or replace function public.conta_justificantes_empresas()
returns table(company_id uuid, account_id uuid, responsable_id text, responsable_nombre text, encendido boolean, bitrix_tarea_id text,
              actualizar_bitrix boolean, portal text)
language sql stable security definer set search_path = public as $$
  select t.company_id, t.account_id, t.responsable_id, t.responsable_nombre, t.encendido, t.bitrix_tarea_id,
         coalesce(c.actualizar, false), c.portal
    from public.conta_justificante_tarea t
    left join public.conta_crm c on c.account_id = t.account_id and c.crm = 'bitrix24'
$$;
revoke all on function public.conta_justificantes_empresas() from public, anon, authenticated;
grant execute on function public.conta_justificantes_empresas() to service_role;

create or replace function public.conta_justificante_parte_guardar(p_company uuid, p_dia date, p_parte jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_c public.company;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el servidor.' using errcode = '42501'; end if;
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  insert into public.conta_justificante_parte (account_id, company_id, dia, resumen, pendientes, comentario, llamadas, escrito, porque, checklist)
  values (v_c.account_id, p_company, p_dia, coalesce(p_parte->'resumen', '{}'), coalesce(p_parte->'pendientes', '[]'), coalesce(p_parte->>'comentario', ''),
          coalesce(p_parte->'llamadas', '[]'), coalesce((p_parte->>'escrito')::boolean, false), p_parte->>'porque', p_parte->'checklist')
  on conflict (company_id, dia) do update set hecho_at = now(), resumen = excluded.resumen, pendientes = excluded.pendientes,
    comentario = excluded.comentario, llamadas = excluded.llamadas, escrito = excluded.escrito, porque = excluded.porque, checklist = excluded.checklist;
  if p_parte ? 'bitrix_tarea_id' and nullif(p_parte->>'bitrix_tarea_id', '') is not null then
    update public.conta_justificante_tarea set bitrix_tarea_id = p_parte->>'bitrix_tarea_id' where company_id = p_company;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.conta_justificante_parte_guardar(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.conta_justificante_parte_guardar(uuid, date, jsonb) to service_role;

-- 6 · Cada mañana -----------------------------------------------------------------------------------------------------------
create or replace function public.conta_justificantes_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_justificante_tarea) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then
    raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-banco-justificantes.' using errcode = '55000';
  end if;
  perform net.http_post(
    url := public._project_url() || '/functions/v1/conta-banco-justificantes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_justificantes_despertar() from public, anon, authenticated;
comment on function public.conta_justificantes_despertar() is
  'A22 · Cada mañana (cron conta-justificantes-despertar, 05:35 UTC, después de la lectura del banco de las 05:02): llama a conta-banco-justificantes, que prepara el parte de cada empresa con tarea. Si falta el secreto, falla (cron lo apunta), no calla.';

do $$
begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-justificantes-despertar') then
        perform cron.unschedule('conta-justificantes-despertar');
      end if;
      perform cron.schedule('conta-justificantes-despertar', '35 5 * * *', $cron$select public.conta_justificantes_despertar()$cron$);
    end if;
  end if;
end $$;

-- 7 · La primera empresa: QBO INTEGRITY (respuestas de Julio, 04/12) --------------------------------------------------------
--   · la tarea, APAGADA, con Julio Colon (usuario 2736 del Bitrix24 de QBO) de responsable;
--   · su dirección de facturas, contacto@asesoriaqbo.es (la que usa y prefiere QBO);
--   · los anticipos de su banco («ANTICIPO de CLIEN…», «ANTICIPO de PROVE…») no llevan factura.
insert into public.conta_justificante_tarea (company_id, account_id, responsable_id, responsable_nombre, encendido, correo_facturas, cambiado_por)
select c.id, c.account_id, '2736', 'Julio Colon', false, 'contacto@asesoriaqbo.es', 'A22 (alta de la primera empresa)'
  from public.company c
 where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
on conflict (company_id) do nothing;
insert into public.conta_justificante_regla (account_id, company_id, contiene, motivo, activa, quien)
select c.id_cuenta, c.id, r.contiene, 'Anticipo (no lleva factura)', true, 'Julio (A22, 04/12)'
  from (select id, account_id id_cuenta from public.company
         where id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655') c
 cross join (values ('ANTICIPO DE CLIEN'), ('ANTICIPO DE PROVE')) r(contiene)
on conflict (company_id, contiene) do nothing;

-- conta_lectura (los agentes) lee las tablas nuevas, si existe el rol.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'conta_lectura') then
    grant select on table public.conta_justificante_decision, public.conta_justificante_regla, public.conta_justificante_tarea,
      public.conta_justificante_parte to conta_lectura;
  end if;
end $$;
