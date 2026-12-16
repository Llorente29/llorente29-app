-- supabase/migrations/20261216T0540_num3_correo_ficha_desde_cegid.sql
--
-- NUM3 (Julio, 16/12, urgente: enviar las facturas de diciembre de la autónoma) · El envío de facturas lee el correo de la
-- ficha fiscal del cliente en Sumied (customer_fiscal.email, _conta_envio_correo_ficha). En 53 de las 58 facturas de diciembre
-- de la autónoma (dc43e21d…, 2026/1/633–689 y 2026/3/18) está vacío: las fichas se trajeron de ERP10 sin el correo. Una de
-- ellas (2026/1/667) ni siquiera tiene ficha fiscal. El correo sí está en lo leído de Cegid (conta_cegid_cliente.email), que
-- es al que ERP10 mandaba sus facturas. Decisión de Julio (16/12, en tarjeta): rellenar la ficha con el de Cegid.
--
-- Qué hace, SOLO en los clientes de esas 58 facturas (anclado por company_id, serie, año y número; nunca por nombre, regla 9):
--   · si su ficha fiscal no tiene correo y Cegid tiene UNO (y válido para el envío, _conta_envio_correo), se pone ese;
--   · si no tiene ficha fiscal, se crea con su nombre (party.name) y ese correo;
--   · el correo que ya hay en una ficha NO se toca nunca; si Cegid tiene dos distintos o uno malo, no se pone nada.
-- Cada cambio se apunta en conta_num3_correo_puesto (nueva), para la vuelta atrás. Ningún correo escrito aquí (T11): sale de la
-- base. No envía nada: el envío sigue apagado hasta que Julio lo encienda.
-- Medido en producción en solo lectura el 16/12 a las 5:35 (Madrid): 58 facturas, 5 con correo en la ficha, 58 con correo en
-- Cegid, 1 sin ficha fiscal. Nada en el camino del pedido. Vuelta atrás:
-- supabase/vuelta-atras/20261216T0540_num3_correo_ficha_desde_cegid.down.sql (quita solo lo que puso esta migración y sigue igual).

create table if not exists public.conta_num3_correo_puesto (
  party_id uuid primary key references public.party (id) on delete cascade,
  account_id uuid not null,
  correo text not null,
  ficha_nueva boolean not null,
  puesto_at timestamptz not null default now()
);
comment on table public.conta_num3_correo_puesto is
  'NUM3 · Los correos que la 20261216T0540 puso en la ficha fiscal (customer_fiscal.email) desde Cegid, y si creó la ficha. Para su vuelta atrás.';
alter table public.conta_num3_correo_puesto enable row level security;
revoke all on public.conta_num3_correo_puesto from public, anon, authenticated;

do $$
declare
  v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_cuenta uuid; v_puestos int; v_nuevas int;
begin
  select account_id into v_cuenta from public.company where id = v_e;
  if v_cuenta is null then
    raise notice 'NUM3: la empresa % no está en esta base; no se toca nada.', v_e;
    return;
  end if;
  create temp table _num3 on commit drop as
  with i as (
    select distinct ci.party_id from public.customer_invoice ci
     where ci.company_id = v_e and ci.fiscal_year = 2026 and ci.status <> 'borrador'
       and ((ci.series_code = '1' and ci.number between 633 and 689) or (ci.series_code = '3' and ci.number = 18))),
  c as (
    select i.party_id, array_agg(distinct lower(btrim(cg.email))) filter (where nullif(btrim(cg.email), '') is not null) correos
      from i
      join public.conta_cobro_cliente cc on cc.company_id = v_e and cc.party_id = i.party_id
      join public.conta_cegid_cliente cg on cg.company_id = v_e and cg.codigo::text = cc.codigo_cliente::text
     group by i.party_id)
  select c.party_id, c.correos[1] correo, (cf.party_id is null) ficha_nueva
    from c left join public.customer_fiscal cf on cf.party_id = c.party_id
   where cardinality(c.correos) = 1 and public._conta_envio_correo(c.correos[1]) is not null
     and (cf.party_id is null or nullif(btrim(cf.email), '') is null);

  insert into public.customer_fiscal (party_id, account_id, legal_name, email)
  select x.party_id, p.account_id, p.name, x.correo from _num3 x join public.party p on p.id = x.party_id and p.account_id = v_cuenta
   where x.ficha_nueva
  on conflict (party_id) do nothing;
  get diagnostics v_nuevas = row_count;

  update public.customer_fiscal cf set email = x.correo
    from _num3 x
   where cf.party_id = x.party_id and cf.account_id = v_cuenta and not x.ficha_nueva and nullif(btrim(cf.email), '') is null;
  get diagnostics v_puestos = row_count;

  insert into public.conta_num3_correo_puesto (party_id, account_id, correo, ficha_nueva)
  select x.party_id, v_cuenta, x.correo, x.ficha_nueva from _num3 x
  on conflict (party_id) do nothing;

  raise notice 'NUM3: % correos puestos en fichas que ya existían y % fichas fiscales nuevas con su correo.', v_puestos, v_nuevas;
end $$;
