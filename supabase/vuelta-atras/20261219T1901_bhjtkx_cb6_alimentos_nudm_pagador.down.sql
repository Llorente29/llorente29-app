-- supabase/vuelta-atras/20261219T1901_bhjtkx_cb6_alimentos_nudm_pagador.down.sql
--
-- CB6 · Vuelta atrás de la tanda 2: el pagador de GoCardless vuelve a «propuesto» con sus tres candidatas, sin ficha, como lo guardó la tanda
-- en «antes»; se quita lo que la tanda escribió en la ficha (el enlace del cobro si no existía, el correo y la decisión).
-- Solo si el enlace sigue como lo dejó la tanda (quien_name «Sumied · CB6 …»).
set local lock_timeout = '20s';
do $$
declare
  v_emp constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_gc  constant text := 'CU00195TPXMSTX';
  v_ficha constant uuid := '6ec6a03e-593c-45e6-9feb-0d1ab34b6a22';
  e public.conta_gc_enlace;
begin
  select * into e from public.conta_gc_enlace where company_id = v_emp and gc_cliente_id = v_gc and quien_name like 'Sumied · CB6%';
  if e.gc_cliente_id is null then return; end if;   -- ya no está como lo dejó la tanda: no se toca
  update public.conta_gc_cliente set party_id = nullif(e.antes -> 'gc_cliente' ->> 'party_id', '')::uuid, casado_por = e.antes -> 'gc_cliente' ->> 'casado_por'
   where company_id = v_emp and gc_id = v_gc;
  if not coalesce((e.antes ->> 'cobro_cliente_era')::boolean, false) then
    delete from public.conta_cobro_cliente where company_id = v_emp and party_id = v_ficha and updated_by_name = 'Sumied · CB6 (OK de Julio 19/12)';
  end if;
  delete from public.conta_gestoria_decision where id = nullif(e.antes ->> 'decision', '')::uuid and quien_name = 'Sumied · CB6 (OK de Julio 19/12)';
  update public.conta_gestoria_diferencia set vigente = true where id = any (array(select jsonb_array_elements_text(e.antes -> 'diferencias')::uuid));
  update public.conta_gc_enlace set party_id = null, por = coalesce(e.antes -> 'enlace' ->> 'por', por), estado = coalesce(e.antes -> 'enlace' ->> 'estado', 'propuesto'),
         candidatas = coalesce(array(select jsonb_array_elements_text(e.antes -> 'enlace' -> 'candidatas')::uuid), candidatas),
         porque = e.antes -> 'enlace' ->> 'porque', quien = null, quien_name = null, decidido_at = null, updated_at = now(), antes = null
   where company_id = v_emp and gc_cliente_id = v_gc;
  update public.customer_fiscal set email = null where party_id = v_ficha and email is not null;   -- la tanda solo lo puso donde no había
end $$;
