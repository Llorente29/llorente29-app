-- supabase/migrations/20261230T0800_cobsa1_cobros_sin_apuntar_aviso.sql
-- cambia: public.conta_gc_cobros_sin_apuntar_avisar · prueba: supabase/staging/sql/20261230_cobsa1_cobros_sin_apuntar_aviso_prueba.sql
--
-- COBSA1 · Aviso interno de cobros de GoCardless sin apuntar (Julio, 30/12: «avisa cuando un cobro lleve más de un día sin apuntar»).
-- Un cobro de conta_gc_asiento (clase «cobro») sin asiento (entry_id nulo) cuya fecha tiene ya más de un día se cuenta en UN correo
-- por despacho y día, con el motivo que ya trae la columna «pendiente» («Sin factura atada», «El cliente no tiene su 430»…).
-- Solo avisa de lo NUEVO: cada cobro se avisa una vez (tabla conta_gc_cobro_aviso). Si después se apunta, no vuelve a salir.
-- SOLO AÑADE: una tabla y una función. NO toca el casador, ni conta_gc_asiento, ni nada del camino del cobro. Nada a clientes: es un
-- correo al despacho por la cola de avisos de siempre (encolar_alerta; techo y pausas de AVI1 incluidos). Sin cifras personales:
-- recuentos, importes, fechas y motivo.
-- Vuelta atrás: supabase/vuelta-atras/20261230T0800_cobsa1_cobros_sin_apuntar_aviso.down.sql

create table if not exists public.conta_gc_cobro_aviso (
  company_id uuid not null references public.company(id) on delete cascade,
  gc_id text not null,
  avisado_en timestamptz not null default now(),
  primary key (company_id, gc_id)
);
alter table public.conta_gc_cobro_aviso enable row level security;
revoke all on public.conta_gc_cobro_aviso from anon, authenticated;
comment on table public.conta_gc_cobro_aviso is 'COBSA1 · Qué cobros de GoCardless sin apuntar ya se han contado por correo (uno por cobro). Solo el servidor.';

create or replace function public.conta_gc_cobros_sin_apuntar_avisar(p_hoy date default (now() at time zone 'Europe/Madrid')::date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_acc record; v_n int; v_total numeric; v_motivos text; v_desde date; v_msg text; v_correos int := 0; v_cobros int := 0;
begin
  for v_acc in
    select distinct g.account_id
      from public.conta_gc_asiento g
     where g.clase = 'cobro' and g.entry_id is null and g.fecha < p_hoy - 1
       and not exists (select 1 from public.conta_gc_cobro_aviso a where a.company_id = g.company_id and a.gc_id = g.gc_id)
  loop
    -- Los nuevos de este despacho: sin asiento, con más de un día de fecha y aún no avisados.
    select count(*), sum(g.importe), min(g.fecha) into v_n, v_total, v_desde
      from public.conta_gc_asiento g
     where g.account_id = v_acc.account_id and g.clase = 'cobro' and g.entry_id is null and g.fecha < p_hoy - 1
       and not exists (select 1 from public.conta_gc_cobro_aviso a where a.company_id = g.company_id and a.gc_id = g.gc_id);
    continue when v_n = 0;
    select string_agg(m.motivo || ': ' || m.n || ' (' || to_char(m.t, 'FM999G999D00') || ' €)', E'\n' order by m.n desc, m.motivo)
      into v_motivos from (select coalesce(nullif(array_to_string(g.pendiente, '; '), ''), 'Sin motivo anotado') motivo, count(*) n, sum(g.importe) t
                    from public.conta_gc_asiento g
                   where g.account_id = v_acc.account_id and g.clase = 'cobro' and g.entry_id is null and g.fecha < p_hoy - 1
                     and not exists (select 1 from public.conta_gc_cobro_aviso a where a.company_id = g.company_id and a.gc_id = g.gc_id)
                   group by 1) m;
    v_msg := 'Hay ' || v_n || ' cobro' || case when v_n > 1 then 's' else '' end || ' de GoCardless por ' || to_char(v_total, 'FM999G999D00')
      || ' € que llevan más de un día sin apuntar en la contabilidad (el más antiguo, del ' || to_char(v_desde, 'DD/MM/YYYY') || E').\n\nPor qué:\n'
      || v_motivos || E'\n\nSe ven en Sumied, en la conciliación de GoCardless de cada empresa, en «Pendiente de revisar». '
      || 'Este correo avisa una sola vez de cada cobro; si se apunta después, no vuelve a salir.';
    begin
      if public.encolar_alerta('cobros_sin_apuntar',
           v_n || ' cobro' || case when v_n > 1 then 's' else '' end || ' de GoCardless sin apuntar (' || to_char(v_total, 'FM999G999D00') || ' €)',
           v_msg, 'cobros_sin_apuntar-' || v_acc.account_id::text || '-' || to_char(p_hoy, 'YYYY-MM-DD'), interval '20 hours', v_acc.account_id, null, null, 'alto') is not null then
        v_correos := v_correos + 1;
        v_cobros := v_cobros + v_n;
        insert into public.conta_gc_cobro_aviso (company_id, gc_id)
          select g.company_id, g.gc_id from public.conta_gc_asiento g
           where g.account_id = v_acc.account_id and g.clase = 'cobro' and g.entry_id is null and g.fecha < p_hoy - 1
          on conflict do nothing;
      end if;
    exception when others then null;  -- un fallo del correo no frena el repaso de los demás despachos
    end;
  end loop;
  return jsonb_build_object('hecho', true, 'correos', v_correos, 'cobros_avisados', v_cobros);
end $$;
comment on function public.conta_gc_cobros_sin_apuntar_avisar(date) is
  'COBSA1 · SOLO service_role, cron 08:30 de Madrid. Un correo por despacho y día con los cobros de GoCardless sin asiento y con más de un día, cada uno una sola vez. No toca nada de contabilidad.';
revoke all on function public.conta_gc_cobros_sin_apuntar_avisar(date) from public, anon, authenticated;
grant execute on function public.conta_gc_cobros_sin_apuntar_avisar(date) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-gc-cobros-sin-apuntar') then perform cron.unschedule('conta-gc-cobros-sin-apuntar'); end if;
      perform cron.schedule('conta-gc-cobros-sin-apuntar', '30 7 * * *', $cron$select public.conta_gc_cobros_sin_apuntar_avisar()$cron$);
    end if;
  end if;
end $$;
