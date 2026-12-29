-- supabase/migrations/20261229T0830_7methj_vex2_cuadre_de_una_sociedad.sql
-- cambia: public.conta_erp10_cuadre_traidas_pendientes · prueba: supabase/staging/sql/20261229_7methj_vex2_cuadre_de_una_sociedad_prueba.sql
--
-- VEX2 · EL CUADRE CON ERP10 DE UNA SOCIEDAD CONCRETA, Y UN TURNO QUE NO DEJA A NADIE ATRÁS. La noche del 28 al 29/12 las sociedades recién dadas de alta
-- ocuparon toda la cola (la que nunca se ha cuadrado iba la primera) y 21 de las que ya estaban se quedaron sin cuadrar.
--
-- AÑADE:
--   1. conta_erp10_cuadre_pedido y conta_erp10_cuadre_pedir(sociedad): la pone la primera de la cola, aunque esta noche ya se cuadrara, y se vuelve a leer
--      ERP10 entero. Sirve para comprobar un arreglo sin esperar a la noche siguiente. El pedido caduca a los 45 minutos: si ERP10 no contesta, no tapa al resto.
-- CAMBIA, con su respaldo:
--   2. conta_erp10_cuadre_traidas_pendientes: primero la pedida, y la que nunca se ha cuadrado cuenta desde el día en que entró (ese día el alta ya comprobó
--      sus saldos, asientos y facturas), en vez de ir siempre la primera.
-- No toca ninguna factura ni ningún asiento, y no llama a ERP10. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261229T0830_7methj_vex2_cuadre_de_una_sociedad.down.sql

create table if not exists public.conta_erp10_cuadre_pedido (
  company_id uuid primary key references public.company (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  pedido_en timestamptz not null default now()
);
create index if not exists conta_erp10_cuadre_pedido_cuenta on public.conta_erp10_cuadre_pedido (account_id);
comment on table public.conta_erp10_cuadre_pedido is
  'VEX2 · Las sociedades traídas de ERP10 que se ha pedido cuadrar ya, y cuándo. Vale 45 minutos o hasta que se cuadra. Solo la escribe conta_erp10_cuadre_pedir.';
alter table public.conta_erp10_cuadre_pedido enable row level security;
revoke all on table public.conta_erp10_cuadre_pedido from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_erp10_cuadre_pedido to service_role;

create or replace function public.conta_erp10_cuadre_pedir(p_company uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.conta_erp10_cuadre_es_traida(p_company) then raise exception 'Esa sociedad no se cuadra en la cola de las traídas de ERP10.' using errcode = '22023'; end if;
  -- Se está leyendo ahora mismo: no se le quita lo que lleva leído.
  if exists (select 1 from public.conta_erp10_cuadre_reserva r where r.company_id = p_company and r.desde > now() - interval '3 minutes') then return false; end if;
  -- Lo que quedara a medias se leyó antes de pedirlo: se empieza de cero.
  delete from public.conta_erp10_cuadre_sociedad_mes m where m.company_id = p_company and m.origen = 'noche';
  insert into public.conta_erp10_cuadre_pedido (company_id, account_id, pedido_en)
  select c.id, c.account_id, clock_timestamp() from public.company c where c.id = p_company
  on conflict (company_id) do update set pedido_en = excluded.pedido_en;
  return true;
end $$;
comment on function public.conta_erp10_cuadre_pedir(uuid) is
  'VEX2 · Pide el cuadre con ERP10 de una sociedad traída: va la primera de la cola durante 45 minutos, aunque ya se cuadrara hoy. No llama a ERP10: después, conta_erp10_cuadre_traidas_despertar(true). Dice que no si se está leyendo.';
revoke all on function public.conta_erp10_cuadre_pedir(uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_pedir(uuid) to service_role;

select public._respaldar_funcion('public.conta_erp10_cuadre_traidas_pendientes(date)', '20261229T0830_7methj_vex2_cuadre_de_una_sociedad');
create or replace function public.conta_erp10_cuadre_traidas_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    join public.company co on co.id = s.company_id
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
    -- VEX2 · La que se ha pedido y todavía no se ha vuelto a cuadrar.
    left join public.conta_erp10_cuadre_pedido p on p.company_id = s.company_id and p.pedido_en > now() - interval '45 minutes'
         and (c.id is null or c.terminado_en < p.pedido_en)
   where (c.id is null or p.company_id is not null or (c.estado = 'no_se_pudo' and c.intento < 6 and c.terminado_en < now() - interval '20 minutes'))
     and public.conta_erp10_cuadre_es_traida(s.company_id) and public.cuenta_puede_salir(s.account_id)
   -- La pedida; la que tiene una lectura a medias de esta noche, antes de empezar otra; y después, la que lleva más noches sin cuadrar. La que nunca se ha
   -- cuadrado, desde el día en que entró: ese día el alta ya la comprobó entera.
   order by p.pedido_en nulls last,
            coalesce(c.intento, 0),
            exists (select 1 from public.conta_erp10_cuadre_sociedad_mes m where m.company_id = s.company_id and m.origen = 'noche'
                     and m.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)) desc,
            coalesce((select max(x.noche) from public.conta_erp10_cuadre x where x.company_id = s.company_id and x.origen = 'noche' and x.estado <> 'no_se_pudo'),
                     (co.created_at at time zone 'Europe/Madrid')::date),
            s.company_id
$$;
comment on function public.conta_erp10_cuadre_traidas_pendientes(date) is
  'CN6 y VEX2 · Las sociedades traídas de ERP10 que faltan por cuadrar esta noche, por turno: la pedida, la que está a medias y la que lleva más sin cuadrar (una nueva, desde que entró). La que cayó espera 20 minutos. Solo lee.';
