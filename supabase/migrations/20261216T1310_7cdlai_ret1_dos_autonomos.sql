-- supabase/migrations/20261216T1310_7cdlai_ret1_dos_autonomos.sql
--
-- RET1 (Julio, 16/12 13:04: «búscalo en Bitrix o donde sea») · Dos clientes de la autónoma que la 1050 no marcó porque ni su
-- NIF, ni su ficha, ni Cegid decían que fueran autónomos. En la copia de Bitrix de Sumied sí: uno tiene contratada el «Alta
-- Autónomo» (agosto de 2026) y el otro está de alta en el IAE en dos actividades empresariales. Se les pone en su ficha la
-- retención de profesionales (15 %), como a los 169 de la 1050. Solo si siguen sin retención en la ficha.
--
-- DESTRUYE O MUEVE (update sobre lo que existe): solo con «autorizo». Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1310_7cdlai_ret1_dos_autonomos.down.sql

do $$
declare v_ret uuid; n int;
begin
  select id into v_ret from public.withholding_rate where is_system and code = 'profesional' and rate = 15;
  if v_ret is null then raise exception 'RET1: no encuentro la retención del sistema «profesional» del 15 %%.'; end if;
  with c as (
    update public.customer_fiscal f
       set withholding_rate_id = v_ret
     where f.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
       and f.party_id in ('3abb2fce-c523-4df5-85ea-b696b0ead0d6', '95839b75-b8b4-4e22-b4b3-1e066d626872')
       and f.withholding_rate_id is null
       and exists (select 1 from public.conta_cobro_cliente cc where cc.party_id = f.party_id and cc.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
    returning 1)
  select count(*) into n from c;
  if n > 2 then raise exception 'RET1: marcaría % clientes, más de 2.', n; end if;
end $$;
