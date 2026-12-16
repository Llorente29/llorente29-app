-- supabase/migrations/20261217T0030_2fz6rv_c5b_cuadre_del_cobro.sql
--
-- C5b · Plan «Enero de Anny desde Sumied» (Julio, 16/12 12:41): el cuadre del cobro. Que cada nota de cargo cuadre con su
-- cargo de GoCardless, cada cargo con su abono (payout) y cada abono con su movimiento en el banco, y que lo que no cuadre
-- o se quede parado más de lo normal se diga en «Revisar el cobro». Y cuánto tarda GoCardless en abonar, medido.
--
-- Qué hace:
--   1. AÑADE conta_gc_payout_partida: las partidas de cada abono de GoCardless (payout_items: cada cobro abonado, cada
--      comisión, cada devolución o contracargo descontado, con su importe con signo, en céntimos con un decimal como lo da
--      GoCardless). La rellena la lectura de GoCardless (conta-gocardless-leer, partidas.ts) una vez por abono pagado:
--      un abono pagado no cambia. Con ellas se sabe por qué un abono trae menos que sus cobros menos la comisión.
--   2. AÑADE conta_pantalla_cuadre_cobro(cuenta, empresa, mes): todo lo del cuadre en UNA lectura (regla de Julio: una
--      pantalla, una lectura): las notas del mes, los cargos de GoCardless del mes y los de esas notas, los abonos que
--      los llevan y los de los 6 meses de antes (para medir el plazo), con sus partidas y los movimientos del banco que
--      pueden ser cada abono (el casado de Bancos, el de «Revisar el banco» y los del mismo neto ± 4 días), y los abonos
--      de GoCardless del banco que no son de ningún abono conocido. QUÉ cuadra y qué no lo decide el navegador
--      (src/modules/conta/gestoria/g05/cuadreCobro.ts, puro, con el criterio de Bancos abonoDeGocardless).
--
-- SOLO AÑADE (el analizador lo dice «sigue»): una tabla nueva y una función nueva. No cambia ninguna función ni ningún
-- dato que exista. Se puede pasar dos veces seguidas (if not exists, create or replace). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T0030_2fz6rv_c5b_cuadre_del_cobro.down.sql

-- ── 1. Las partidas de cada abono ──────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_gc_payout_partida (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  payout_gc_id text not null,
  -- El orden en que la da GoCardless (0, 1, 2…): dos partidas pueden ser iguales (dos comisiones del mismo importe).
  n integer not null check (n >= 0),
  -- payment_paid_out, gocardless_fee, app_fee, payment_charged_back, payment_refunded, payment_failed, refund,
  -- refund_funds_returned, revenue_share, surcharge_fee… (tal cual; uno nuevo de GoCardless entra igual).
  tipo text not null check (char_length(tipo) between 1 and 60),
  pago_gc_id text,
  -- Con signo (abono +, cargo −) y en céntimos con un decimal, como lo da GoCardless («-74.8»).
  cent numeric(14,1) not null,
  leido_at timestamptz not null default now(),
  primary key (company_id, payout_gc_id, n)
);
comment on table public.conta_gc_payout_partida is
  'C5b · Las partidas de cada abono de GoCardless (payout_items), una vez por abono pagado. La suma, redondeada al céntimo, es el neto del abono.';
create index if not exists conta_gc_payout_partida_pago on public.conta_gc_payout_partida (company_id, pago_gc_id) where pago_gc_id is not null;
alter table public.conta_gc_payout_partida enable row level security;
drop policy if exists conta_gc_payout_partida_leer on public.conta_gc_payout_partida;
create policy conta_gc_payout_partida_leer on public.conta_gc_payout_partida for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_gc_payout_partida from anon;
grant select on public.conta_gc_payout_partida to authenticated;

-- ── 2. El cuadre, en una lectura ───────────────────────────────────────────────────────────────────────────────────────
-- Todo filtrado por la empresa Y por su cuenta (regla 9). Solo lee.
create or replace function public.conta_pantalla_cuadre_cobro(p_cuenta uuid, p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_desde date;
  v_hasta date;
  v_banco uuid;
  v_notas jsonb;
  v_cargos jsonb;
  v_ids text[];
  v_payouts text[];
begin
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not public.belongs_to_account(p_cuenta) or not exists (select 1 from public.company c where c.id = p_company and c.account_id = p_cuenta) then
    raise exception 'Esa empresa no es de tu cuenta.' using errcode = '42501';
  end if;
  v_desde := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_hasta := (v_desde + interval '1 month')::date - 1;
  select g.abono_treasury_id into v_banco from public.conta_cobro_gocardless g where g.company_id = p_company and g.account_id = p_cuenta;

  -- Las notas del mes: las numeradas y las que tienen cargo (un recibo del sandbox sin número también se cuadra).
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'numero', r.numero, 'cliente', p.name, 'cliente_id', r.party_id,
           'cobrar_cent', r.cobrar_cent, 'estado', r.estado, 'decision', r.decision, 'gc_cobro_id', r.gc_cobro_id, 'gc_estado', r.gc_estado,
           'cargo_el', r.cargo_el, 'enviado_at', r.enviado_at, 'confirmado_el', r.confirmado_el, 'emitida_at', r.emitida_at,
           'anulada_motivo', r.anulada_motivo, 'factura', (select i.number_text from public.customer_invoice i where i.id = r.invoice_id))
           order by r.numero nulls last, p.name), '[]'::jsonb),
         coalesce(array_agg(r.gc_cobro_id) filter (where r.gc_cobro_id is not null), '{}')
    into v_notas, v_ids
    from public.conta_recibo r join public.party p on p.id = r.party_id
   where r.company_id = p_company and r.account_id = p_cuenta and r.mes = p_mes and (r.numero is not null or r.gc_cobro_id is not null);

  -- Los cargos de GoCardless del mes (por su día de cargo) y los de esas notas, con su cliente.
  select coalesce(jsonb_agg(jsonb_build_object('id', c.gc_id, 'fecha', c.fecha, 'importe', c.importe, 'estado', c.estado,
           'suscripcion', c.suscripcion_gc_id, 'payout', c.payout_gc_id, 'devuelto_el', c.devuelto_el, 'motivo', coalesce(c.motivo_es, c.motivo),
           'descripcion', c.descripcion, 'cliente', coalesce(pa.name, gl.nombre), 'cliente_id', coalesce(gl.party_id, null)) order by c.fecha, c.gc_id), '[]'::jsonb),
         coalesce(array_agg(distinct c.payout_gc_id) filter (where c.payout_gc_id is not null), '{}')
    into v_cargos, v_payouts
    from public.conta_gc_cobro c
    left join public.conta_gc_mandato m on m.company_id = c.company_id and m.gc_id = c.mandato_gc_id
    left join public.conta_gc_cliente gl on gl.company_id = c.company_id and gl.gc_id = m.gc_cliente_id
    left join public.party pa on pa.id = gl.party_id
   where c.company_id = p_company and c.account_id = p_cuenta and (c.fecha between v_desde and v_hasta or c.gc_id = any(v_ids));

  return jsonb_build_object(
    'mes', p_mes,
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'banco_id', v_banco,
    'banco', (select t.name from public.treasury_account t where t.id = v_banco and t.company_id = p_company),
    -- Hasta qué día está leído el banco del abono: sin movimientos de después, no se puede decir que un abono no llegó.
    'banco_hasta', (select max(b.op_date) from public.bank_movement b where b.company_id = p_company and b.account_id = p_cuenta
                      and (v_banco is null or b.treasury_account_id = v_banco)),
    'cobro_real', (select coalesce(g.cobro_real, false) from public.conta_cobro_gocardless g where g.company_id = p_company and g.account_id = p_cuenta),
    'notas', v_notas,
    'cargos', v_cargos,
    -- Los abonos de esos cargos y los de los 6 meses de antes (para el plazo), con sus cobros, sus partidas y su banco.
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('id', o.gc_id, 'llegada', o.llegada, 'importe', o.importe, 'comision', o.comision,
          'estado', o.estado, 'referencia', o.referencia,
          'cobros', (select coalesce(jsonb_agg(jsonb_build_object('id', c.gc_id, 'fecha', c.fecha, 'importe', c.importe, 'estado', c.estado) order by c.fecha, c.gc_id), '[]'::jsonb)
                       from public.conta_gc_cobro c where c.company_id = o.company_id and c.payout_gc_id = o.gc_id),
          'partidas', (select jsonb_agg(jsonb_build_object('tipo', x.tipo, 'pago', x.pago_gc_id, 'cent', x.cent) order by x.n)
                         from public.conta_gc_payout_partida x where x.company_id = o.company_id and x.payout_gc_id = o.gc_id),
          'casado', (select bm.movement_id from public.bank_match bm where bm.id = o.match_id and bm.company_id = o.company_id and bm.undone_at is null),
          'revisado', (select rv.movement_id from public.conta_banco_revision rv where rv.company_id = o.company_id and rv.gc_payout_id = o.gc_id and rv.estado = 'casado' limit 1),
          'movimientos', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'fecha', b.op_date, 'importe', b.amount,
                             'concepto', concat_ws(' · ', b.bank_concept, b.counterparty)) order by b.op_date, b.id), '[]'::jsonb)
                            from public.bank_movement b
                           where b.company_id = o.company_id and b.account_id = p_cuenta and (v_banco is null or b.treasury_account_id = v_banco)
                             and o.llegada is not null and b.amount = o.importe and b.op_date between o.llegada - 4 and o.llegada + 4))
          order by o.llegada, o.gc_id)
        from public.conta_gc_payout o
       where o.company_id = p_company and o.account_id = p_cuenta
         and (o.gc_id = any(v_payouts) or o.llegada between (v_desde - interval '6 months')::date and v_hasta + 31)), '[]'::jsonb),
    -- Los ingresos del banco que nombran a GoCardless desde el mes hasta 31 días después: los que no son de ningún abono
    -- conocido se dicen (dinero de GoCardless que Sumied no sabe de qué es).
    'ingresos_gc', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'fecha', b.op_date, 'importe', b.amount,
          'concepto', concat_ws(' · ', b.bank_concept, b.counterparty)) order by b.op_date, b.id)
        from public.bank_movement b
       where b.company_id = p_company and b.account_id = p_cuenta and (v_banco is null or b.treasury_account_id = v_banco)
         and b.amount > 0 and b.op_date between v_desde and v_hasta + 31
         and concat_ws(' ', b.bank_concept, b.counterparty, b.clean_concept) ~* 'go\s*cardless'), '[]'::jsonb)
  );
end $$;
comment on function public.conta_pantalla_cuadre_cobro(uuid, uuid, text) is
  'C5b · El cuadre del cobro de un mes en una lectura: notas, cargos de GoCardless, abonos con sus partidas y el banco. Solo lee.';
revoke all on function public.conta_pantalla_cuadre_cobro(uuid, uuid, text) from public, anon;
grant execute on function public.conta_pantalla_cuadre_cobro(uuid, uuid, text) to authenticated, service_role;
