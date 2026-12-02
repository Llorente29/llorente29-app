-- supabase/migrations/20261202T1340_a05_anny_remates_datos.sql
--
-- A05 · DATOS de la autónoma (Julio, 02/12). Solo su empresa (dc43e21d-…): QBO no se toca (de QBO solo se LEE la dirección
-- de su cliente 389 de Cegid, que es la única de BUBBLEDETAIL en Cegid).
--
--   1. La ficha de BUBBLEDETAIL (la de su cliente 739 de Cegid, enlazada por la 2250): el nombre «BUBLEDETAIL SL» (como
--      llegó de Bitrix24) pasa a «BUBBLEDETAIL SL» (party.name y customer_fiscal.legal_name), y su dirección, la de Cegid:
--      en el Cegid de la autónoma su cliente 739 no tiene dirección; la única es la del cliente 389 de QBO (calle, código
--      postal, población y provincia, tal cual). Antes tenía la de Bitrix24, en una sola línea.
--   2. El cobro de 60,50 € del 23/11 («FISCALIZACION IRPF 2025 …», concepto 0017 de su Cegid, cliente 1458): su línea de la
--      factura dice «Renta anual 2025», no el título del concepto en su Cegid («RENTA ANUAL AÑO 2024», que no se cambia). Es
--      «Añadir un texto» con «en lugar del nombre» (la 1330), apuntado por Julio: una corrección de su línea de noviembre,
--      serie 1, cliente 1458, que se ve y se deshace en «Revisar las facturas» como cualquier otra.
--
-- destruye: update sobre party y customer_fiscal (una ficha) e insert en conta_factura_correccion. Por eso pide autorizo.
-- Con su respaldo (conta_respaldo_a05) para la vuelta atrás. Para si algo no está como se midió el 02/12 (solo SELECT).
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261202T1340_a05_anny_remates_datos.down.sql

create table if not exists public.conta_respaldo_a05 (
  que   text not null,
  clave text not null,
  antes jsonb,
  at    timestamptz not null default now(),
  primary key (que, clave)
);
comment on table public.conta_respaldo_a05 is
  'A05 · Cómo estaban, antes de la 1340, la ficha de BUBBLEDETAIL de la autónoma y la corrección de la línea de 60,50 € del 23/11: para la vuelta atrás.';
alter table public.conta_respaldo_a05 enable row level security;
revoke all on public.conta_respaldo_a05 from public, anon, authenticated;

do $$
declare
  v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_party constant uuid := '61a5152c-224c-41e5-931e-b6583a734dcf';
  v_cobro constant text := 'PM01Y02PX0XBPAKZ2YGZW7CV4A8C';
  v_quien constant text := 'Julio (02/12, A05)';
  v_cuenta uuid; v_dir record; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A05 · 1340: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id into v_cuenta from public.company where id = v_e;

  -- 1 · La ficha de BUBBLEDETAIL.
  if not exists (select 1 from public.party where id = v_party and account_id = v_cuenta and name = 'BUBLEDETAIL SL') then
    raise exception 'A05 · 1340: la ficha de BUBBLEDETAIL no se llama «BUBLEDETAIL SL» como el 02/12. No se toca nada.';
  end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_party and codigo_cliente = 739) then
    raise exception 'A05 · 1340: la ficha de BUBBLEDETAIL no tiene el código 739 de su Cegid como el 02/12. No se toca nada.';
  end if;
  if not exists (select 1 from public.customer_fiscal where party_id = v_party and account_id = v_cuenta and legal_name = 'BUBLEDETAIL SL' and fiscal_postal_code = '28703') then
    raise exception 'A05 · 1340: los datos fiscales de BUBBLEDETAIL no están como el 02/12. No se toca nada.';
  end if;
  if exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = 739 and coalesce(direccion, codigo_postal, poblacion, provincia) is not null) then
    raise exception 'A05 · 1340: el cliente 739 del Cegid de la autónoma ya tiene dirección: se mira antes cuál vale.';
  end if;
  select direccion, codigo_postal, poblacion, provincia into v_dir from public.conta_cegid_cliente
   where company_id = v_qbo and codigo = 389 and nombre_fiscal = 'BUBBLEDETAIL SL';
  if v_dir.direccion is distinct from 'C/ Rodríguez San Pedro 8,Parking Índigo' or v_dir.codigo_postal is distinct from '28015'
     or v_dir.poblacion is distinct from 'MADRID' or v_dir.provincia is distinct from 'MADRID' then
    raise exception 'A05 · 1340: la dirección del cliente 389 de Cegid (QBO) no es la del 02/12. No se toca nada.';
  end if;
  insert into public.conta_respaldo_a05 (que, clave, antes)
  select 'ficha', v_party::text, jsonb_build_object('name', p.name, 'updated_at', p.updated_at, 'legal_name', f.legal_name, 'fiscal_street', f.fiscal_street,
           'fiscal_postal_code', f.fiscal_postal_code, 'fiscal_city', f.fiscal_city, 'fiscal_province', f.fiscal_province, 'f_updated_at', f.updated_at)
    from public.party p join public.customer_fiscal f on f.party_id = p.id where p.id = v_party;
  update public.party set name = 'BUBBLEDETAIL SL' where id = v_party and account_id = v_cuenta;
  update public.customer_fiscal set legal_name = 'BUBBLEDETAIL SL', fiscal_street = v_dir.direccion, fiscal_postal_code = v_dir.codigo_postal,
         fiscal_city = v_dir.poblacion, fiscal_province = v_dir.provincia
   where party_id = v_party and account_id = v_cuenta;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'A05 · 1340: se iba a cambiar 1 ficha y salen %.', v_n; end if;

  -- 2 · «Renta anual 2025» en la línea del cobro de 60,50 € del 23/11.
  if not exists (select 1 from public.conta_gc_cobro where company_id = v_e and gc_id = v_cobro and importe = 60.50 and fecha = date '2026-11-23'
                   and estado in ('confirmed', 'paid_out')) then
    raise exception 'A05 · 1340: el cobro de 60,50 € del 23/11 no está como el 02/12. No se toca nada.';
  end if;
  if not exists (select 1 from public.conta_gc_cobro g join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
                   join public.conta_gc_cliente c on c.company_id = g.company_id and c.gc_id = m.gc_cliente_id
                   join public.conta_cobro_cliente cc on cc.company_id = g.company_id and cc.party_id = c.party_id
                  where g.company_id = v_e and g.gc_id = v_cobro and cc.codigo_cliente = 1458) then
    raise exception 'A05 · 1340: el cobro de 60,50 € del 23/11 ya no es de la ficha con el código 1458. No se toca nada.';
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and clave = v_cobro and deshecho_at is null) then
    raise exception 'A05 · 1340: la línea del cobro de 60,50 € ya tiene una corrección viva: no se pisa.';
  end if;
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id)
  values (v_cuenta, v_e, date '2026-11-01', 1458, '1', v_cobro, 'servicio', '{"texto":"Renta anual 2025","en_lugar_del_nombre":true}'::jsonb, v_quien, null);
  insert into public.conta_respaldo_a05 (que, clave, antes) values ('correccion', v_cobro, null);
  raise notice 'A05 · 1340: BUBBLEDETAIL con su nombre y la dirección de Cegid; «Renta anual 2025» en la línea de 60,50 € del 23/11.';
end $$;
