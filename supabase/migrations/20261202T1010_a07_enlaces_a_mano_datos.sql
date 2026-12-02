-- supabase/migrations/20261202T1010_a07_enlaces_a_mano_datos.sql
--
-- A07 · DATOS de la autónoma (02/12). Solo su empresa (dc43e21d-…). QBO no se toca.
--
-- Qué pasó: la tanda 2250 (#917) ató a mano 20 clientes de GoCardless a su ficha en conta_gc_enlace (por «persona», en «atado»),
-- pero la lectura de GoCardless solo hacía caso a lo atado a mano en la ficha (conta_gestoria_decision): en la lectura de las 09:16
-- (Madrid) volvió a casarlos sola y reescribió conta_gc_cliente.party_id (13 de los 20 en otra ficha o en ninguna: 11 a NULL) y dejó
-- un cliente de GoCardless también en otra ficha casada por correo (conta_cobro_cliente). La relación del mes lee esos dos sitios:
-- los cobros de laboral de uno se iban al cliente 18 (otra persona) y los de otros 21 cobros, sin cliente. La lectura ya no lo hace
-- (conta-gocardless-leer, A07: lo atado a mano en conta_gc_enlace manda y no se casa también con otra ficha); esto deja los datos
-- como si lo hubiera hecho siempre:
--   1. conta_gc_cliente.party_id = la ficha de su enlace atado a mano (casado_por «persona»): 16 filas (13 con otra ficha o sin
--      ninguna; 3 ya en su ficha, que decían «correo»).
--   2. conta_cobro_cliente: la otra ficha que tenía ese mismo cliente de GoCardless casado solo (no por una persona) se queda sin él
--      (gc_cliente_id y gc_casado_por a NULL; su código de cliente no se toca): 1 fila.
--
-- destruye: update sobre conta_gc_cliente y conta_cobro_cliente (filas que existen). Por eso pide autorizo.
-- Con su respaldo (conta_respaldo_a07) para la vuelta atrás. Para si no está como se midió el 02/12 (solo SELECT).
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T1010_a07_enlaces_a_mano_datos.down.sql

create table if not exists public.conta_respaldo_a07 (
  que   text not null,
  clave text not null,
  antes jsonb,
  at    timestamptz not null default now(),
  primary key (que, clave)
);
comment on table public.conta_respaldo_a07 is
  'A07 · Cómo estaban, antes de la 1010, conta_gc_cliente.party_id de los clientes de GoCardless atados a mano de la autónoma y la ficha que tenía uno de ellos casado por correo: para la vuelta atrás.';
alter table public.conta_respaldo_a07 enable row level security;
revoke all on public.conta_respaldo_a07 from public, anon, authenticated;

do $$
declare
  v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A07 · 1010: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_gc_enlace e where e.company_id = v_e and e.estado = 'atado' and e.por = 'persona' and e.party_id is not null
               and not exists (select 1 from public.conta_gc_cliente g where g.company_id = e.company_id and g.gc_id = e.gc_cliente_id)) then
    raise exception 'A07 · 1010: hay un cliente de GoCardless atado a mano que no está en lo leído de GoCardless. No se toca nada.';
  end if;

  -- 1 · conta_gc_cliente.party_id, el de su enlace atado a mano.
  insert into public.conta_respaldo_a07 (que, clave, antes)
  select 'gc_cliente', g.gc_id, jsonb_build_object('party_id', g.party_id, 'casado_por', g.casado_por)
    from public.conta_gc_cliente g join public.conta_gc_enlace e on e.company_id = g.company_id and e.gc_cliente_id = g.gc_id
   where g.company_id = v_e and e.estado = 'atado' and e.por = 'persona' and e.party_id is not null
     and (g.party_id is distinct from e.party_id or g.casado_por is distinct from 'persona');
  update public.conta_gc_cliente g set party_id = e.party_id, casado_por = 'persona'
    from public.conta_gc_enlace e
   where g.company_id = v_e and e.company_id = g.company_id and e.gc_cliente_id = g.gc_id and e.estado = 'atado' and e.por = 'persona' and e.party_id is not null
     and (g.party_id is distinct from e.party_id or g.casado_por is distinct from 'persona');
  get diagnostics v_n = row_count;
  if v_n > 20 then raise exception 'A07 · 1010: se iban a cambiar como mucho 20 clientes de GoCardless y salen %.', v_n; end if;
  raise notice 'A07 · 1010: % clientes de GoCardless con la ficha de su enlace atado a mano.', v_n;

  -- 2 · La otra ficha casada sola con un cliente de GoCardless atado a mano a otra.
  insert into public.conta_respaldo_a07 (que, clave, antes)
  select 'cobro_cliente', c.party_id::text, jsonb_build_object('gc_cliente_id', c.gc_cliente_id, 'gc_casado_por', c.gc_casado_por, 'updated_at', c.updated_at, 'updated_by_name', c.updated_by_name)
    from public.conta_cobro_cliente c join public.conta_gc_enlace e on e.company_id = c.company_id and e.gc_cliente_id = c.gc_cliente_id
   where c.company_id = v_e and e.estado = 'atado' and e.por = 'persona' and e.party_id is not null and c.party_id <> e.party_id
     and c.gc_casado_por is distinct from 'persona';
  update public.conta_cobro_cliente c set gc_cliente_id = null, gc_casado_por = null, updated_at = now(), updated_by_name = 'A07 · atado a mano a otra ficha'
    from public.conta_gc_enlace e
   where c.company_id = v_e and e.company_id = c.company_id and e.gc_cliente_id = c.gc_cliente_id and e.estado = 'atado' and e.por = 'persona'
     and e.party_id is not null and c.party_id <> e.party_id and c.gc_casado_por is distinct from 'persona';
  get diagnostics v_n = row_count;
  if v_n > 5 then raise exception 'A07 · 1010: se iban a quitar como mucho 5 fichas casadas solas y salen %.', v_n; end if;
  raise notice 'A07 · 1010: % fichas casadas solas sin el cliente de GoCardless atado a mano a otra.', v_n;
end $$;
