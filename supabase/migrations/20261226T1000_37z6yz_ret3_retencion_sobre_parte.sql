-- supabase/migrations/20261226T1000_37z6yz_ret3_retencion_sobre_parte.sql
-- cambia: public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text) · prueba: supabase/staging/sql/20261226_37z6yz_ret3_retencion_sobre_parte_prueba.sql
-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261226_37z6yz_ret3_retencion_sobre_parte_prueba.sql
-- cambia: public.conta_erp10_recibida_cola · prueba: supabase/staging/sql/20261226_37z6yz_ret3_retencion_sobre_parte_prueba.sql
--
-- RET3 (Julio, 26/12/2026, sobre las facturas que se quedaban para meter a mano en Cegid: «¿eso no lo puedes hacer tú, por la API o de alguna forma? No se
-- pueden quedar pendientes»). La asesoría lleva retención del 15 % y sus extras (vigilancia, renta, recargo) no. Al llegar al cliente, Sumied apuntaba como base de la
-- retención la de toda la factura: salía un 11,67 % que no existe y la subida a Cegid la paraba. En Cegid van con BaseRetencion = la parte que retiene (medido: 32).
--
-- 1 · La factura que emite el despacho llega a los libros de su cliente con la base de su retención: la de sus líneas con retención, si con su % dan lo retenido.
-- 2 · Las que ya habían llegado con toda la base, desde el 01/10/2026, sin asiento y sin subir a Cegid, se corrigen: solo esa casilla. El importe retenido no cambia.
-- 3 · Las paradas por su retención se vuelven a intentar solas en una hora (cuando ya está desplegada la función que sabe mandarlas), con todos sus frenos.
-- Nada presentado se toca. Nada va a clientes. Vuelta atrás: supabase/vuelta-atras/20261226T1000_37z6yz_ret3_retencion_sobre_parte.down.sql.

create or replace function public._conta_emitida_base_retencion(p_emitida uuid) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select case when abs(l.retenido - i.withholding_amount) <= 0.02 then l.base else i.base end
    from public.customer_invoice i
    left join lateral (select sum(x.amount) as base, sum(x.amount * w.rate / 100) as retenido
                         from public.customer_invoice_line x join public.withholding_rate w on w.id = x.withholding_rate_id where x.invoice_id = i.id) l on true
   where i.id = p_emitida
$$;
comment on function public._conta_emitida_base_retencion(uuid) is 'RET3 · La base sobre la que retiene una emitida: la de sus líneas con retención, si con su % dan lo retenido; si no, la de toda la factura.';
revoke all on function public._conta_emitida_base_retencion(uuid) from public, anon, authenticated;
grant execute on function public._conta_emitida_base_retencion(uuid) to service_role;

do $$
declare
  f constant text := 'public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)'; v_def text := pg_get_functiondef(f::regprocedure);
  viejo constant text := 'case when v_ret is not null then i.base end'; nuevo constant text := 'case when v_ret is not null then public._conta_emitida_base_retencion(i.id) /* RET3 */ end';
begin
  if strpos(v_def, nuevo) > 0 then return; end if;   -- ya pasó
  if (length(v_def) - length(replace(v_def, viejo, ''))) / length(viejo) <> 1 then raise exception 'RET3: % no es la medida: no se toca.', f; end if;
  perform public._respaldar_funcion(f, '20261226T1000_37z6yz_ret3_retencion_sobre_parte');
  execute replace(v_def, viejo, nuevo);
end $$;

-- Cómo estaba y cómo queda cada fila que cambia, para la vuelta atrás.
create table if not exists public.conta_ret3_respaldo (
  invoice_id uuid not null, que text not null check (que in ('base', 'cola')), base_antes numeric, base_ahora numeric, cola_antes timestamptz, cola_ahora timestamptz,
  guardado_en timestamptz not null default now(), primary key (invoice_id, que));
comment on table public.conta_ret3_respaldo is 'RET3 · Cómo estaban la base de la retención y el turno de subida que cambió la tanda 20261226T1000. Solo para su vuelta atrás.';
alter table public.conta_ret3_respaldo enable row level security;
revoke all on public.conta_ret3_respaldo from public, anon, authenticated;

insert into public.conta_ret3_respaldo (invoice_id, que, base_antes, base_ahora)
select v.id, 'base', v.withholding_base, public._conta_emitida_base_retencion(e.emitida_id)
  from public.supplier_invoice v join public.conta_emitida_a_cliente e on e.recibida_id = v.id join public.customer_invoice i on i.id = e.emitida_id
 where v.invoice_date >= date '2026-10-01' and v.journal_entry_id is null and v.import_run_id is null
   and v.withholding_base = v.tax_base_total and abs(v.withholding_amount) = abs(i.withholding_amount) and v.tax_base_total = i.base
   and public._conta_emitida_base_retencion(e.emitida_id) is distinct from v.withholding_base
   and not exists (select 1 from public.conta_erp10_vinculo k where k.doc_id = v.id and k.company_id = v.company_id)
   and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = v.id and k.tipo = 'recibida')
    on conflict do nothing;
update public.supplier_invoice v set withholding_base = r.base_ahora
  from public.conta_ret3_respaldo r where r.invoice_id = v.id and r.que = 'base' and v.withholding_base = r.base_antes and v.journal_entry_id is null and v.invoice_date >= date '2026-10-01';

-- Nunca antes de su último cambio de grupo: si no, la cola la daría por cambiada y la mandaría ya, con la función de antes.
insert into public.conta_ret3_respaldo (invoice_id, que, cola_antes, cola_ahora)
select q.invoice_id, 'cola', q.cambiado_en, greatest(now() - interval '23 hours', (select max(g.cambiado_en) from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = q.invoice_id))
  from public.conta_erp10_recibida_cola q
 where q.estado = 'parada' and q.ultimo_error like 'Lleva una retención del % que aún no está medida en ERP10%' and q.cambiado_en > now() - interval '23 hours'
   and not exists (select 1 from public.conta_erp10_vinculo k where k.doc_id = q.invoice_id and k.company_id = q.company_id)
    on conflict do nothing;
update public.conta_erp10_recibida_cola q set cambiado_en = r.cola_ahora
  from public.conta_ret3_respaldo r where r.invoice_id = q.invoice_id and r.que = 'cola' and q.estado = 'parada' and q.cambiado_en = r.cola_antes;
