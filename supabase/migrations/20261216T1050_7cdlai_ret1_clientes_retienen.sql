-- supabase/migrations/20261216T1050_7cdlai_ret1_clientes_retienen.sql
--
-- RET1 (Julio, 16/12) · LA MARCA «SE LE FACTURA CON RETENCIÓN» EN LA FICHA DE LOS CLIENTES DE LA AUTÓNOMA. Decisión de Julio
-- (tarjeta RET1, 16/12 9:14): desde enero, el 15 % de retención en todas las líneas de las facturas de la autónoma (persona
-- física, actividad profesional) a sociedades y a autónomos; a particulares, sin retención. La marca es la retención de la ficha
-- del cliente (customer_fiscal.withholding_rate_id = la del sistema «profesional», 15 %), la que ya edita la ficha.
--
-- QUÉ TOCA, y solo eso: los clientes de la autónoma (conta_cobro_cliente de la empresa dc43e21d…, en su cuenta, regla 9) con NIF
-- y SIN retención en su ficha que son:
--   · una entidad por su NIF (A, B, C, D, E, F, G, H, J, U, V, W: sociedades, comunidades de bienes, asociaciones…), o
--   · una persona con alguna factura de Cegid de 2026 de la autónoma con retención (así se le facturaba), o
--   · una persona marcada como autónoma en su ficha (entity_kind = 'self_employed').
-- No toca a nadie que ya tenga una retención en la ficha, ni a los clientes sin NIF, ni a ningún otro campo.
--
-- Medido en producción (solo lectura, 16/12 10:40 Madrid): 515 clientes de la autónoma; 169 cumplen (30 entidades por su NIF y
-- 139 personas), los 169 sin retención en la ficha. Ninguna ficha de la cuenta tenía la retención de profesionales. La guarda,
-- si toca más de 200 (el número de hoy puede crecer si entran clientes antes del real; entonces se vuelve a medir).
--
-- DESTRUYE O MUEVE (update sobre lo que existe): solo con «autorizo». Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1050_7cdlai_ret1_clientes_retienen.down.sql

do $$
declare v_ret uuid; n int;
begin
  select id into v_ret from public.withholding_rate where is_system and code = 'profesional' and rate = 15;
  if v_ret is null then raise exception 'RET1: no encuentro la retención del sistema «profesional» del 15 %%.'; end if;
  with c as (
    update public.customer_fiscal f
       set withholding_rate_id = v_ret
      from public.conta_cobro_cliente cc
      join public.party p on p.id = cc.party_id and p.account_id = cc.account_id
     where cc.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and cc.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
       and f.party_id = cc.party_id and f.account_id = cc.account_id
       and f.withholding_rate_id is null
       and regexp_replace(coalesce(p.tax_id, ''), '[^A-Za-z0-9]', '', 'g') <> ''
       and (upper(left(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g'), 1)) in ('A','B','C','D','E','F','G','H','J','U','V','W')
            or f.entity_kind = 'self_employed'
            or exists (select 1 from public.conta_cegid_factura g
                        where g.company_id = cc.company_id and g.ejercicio = 2026 and g.cliente = cc.codigo_cliente and coalesce(g.retencion, 0) <> 0))
    returning 1)
  select count(*) into n from c;
  if n > 200 then raise exception 'RET1: marcaría % clientes, más de los 169 medidos el 16/12: vuelve a medir.', n; end if;
  raise notice 'RET1: % clientes de la autónoma marcados con la retención del 15 %%.', n;
end $$;
