-- supabase/vuelta-atras/20261209T1300_a20m_clientes_1260_1262.down.sql
--
-- Vuelta atrás de la 1300 (A20m): fuera los «Atar» y las filas de cobro de 1260, 1261 y 1262 que puso, y la ficha del 1262
-- (si no tiene nada más). Si alguno ya tiene un asiento o una factura, PARA.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_p1262 constant uuid := '98031ef0-a398-4221-a4ad-e0e6ebae7bf9';
  v_quien constant text := 'Julio Gª Colón (04/12, A20m)';
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  if not exists (select 1 from public.conta_cegid_atado where company_id = v_e and quien = v_quien) then
    raise notice 'A20m · 1300 vuelta atrás: nada que deshacer.'; return;
  end if;
  if exists (select 1 from public.journal_line l join public.conta_cobro_cliente c on c.party_id = l.party_id
              where c.company_id = v_e and c.codigo_cliente in (1260, 1261, 1262) and l.company_id = v_e and l.created_at > (select min(at) from public.conta_cegid_atado where company_id = v_e and quien = v_quien))
     or exists (select 1 from public.customer_invoice where party_id = v_p1262) then
    raise exception 'A20m · 1300 vuelta atrás: ya hay asientos o facturas de estos clientes después de la 1300: PARA.';
  end if;
  delete from public.conta_cobro_cliente where company_id = v_e and codigo_cliente in (1260, 1261, 1262)
     and party_id in (select party_id from public.conta_cegid_atado where company_id = v_e and quien = v_quien);
  delete from public.conta_cegid_atado where company_id = v_e and quien = v_quien;
  delete from public.customer_fiscal where party_id = v_p1262;
  delete from public.party_role where party_id = v_p1262;
  delete from public.party where id = v_p1262;
  raise notice 'A20m · 1300 vuelta atrás: los 3 clientes, como estaban.';
end $vuelta$;
