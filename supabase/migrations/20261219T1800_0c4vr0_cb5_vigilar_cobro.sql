-- supabase/migrations/20261219T1800_0c4vr0_cb5_vigilar_cobro.sql
--
-- CB5 · EL CONTROL NOCTURNO DEL COBRO (diseño aprobado por Julio 19/12, cobro_ficha_cb.md). SOLO AÑADE: dos tablas nuevas (vacías salvo una
-- fila de configuración para Anny), una función y un cron. Nada de lo que existe cambia; nada en el camino del pedido; no escribe en ninguna
-- tabla de cobro ni de facturas.
--
--   conta_cobro_vigilancia_config · qué empresa se vigila, para qué mes y entre qué noches (Anny: enero de 2027, del 22 al 29/12/2026).
--   conta_cobro_vigilancia_foto   · la foto de cada noche, una fila por ficha: su estado y una huella de lo que decide el cobro.
--   conta_cobro_vigilar(p_noche)  · pasa la misma vara de CB1 (_conta_cobro_comprobar_filas), guarda la foto, la compara con la noche
--                                   anterior y manda UN correo interno a Julio (cola de avisos, nunca a clientes) si alguna ficha frena
--                                   o ha cambiado. La última noche manda además el cierre aunque todo esté verde: el silencio no es «bien».
--   cron conta-cobro-vigilar · cada día a las 03:30 UTC; la función solo actúa dentro de la ventana de cada configuración.
-- Sin importes: el correo lleva recuentos, nombres de ficha y los títulos (genéricos) de las comprobaciones que fallan.
-- Regla 9: todo por la cuenta de la empresa. Solo el servicio. Se puede pasar dos veces.

create table if not exists public.conta_cobro_vigilancia_config (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  desde date not null,
  hasta date not null check (hasta >= desde),
  activa boolean not null default true
);
comment on table public.conta_cobro_vigilancia_config is
  'CB5 · Empresas cuyo cobro del mes se vigila cada noche entre desde y hasta (hora de Madrid). Solo el servicio.';

create table if not exists public.conta_cobro_vigilancia_foto (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  noche date not null,
  mes text not null,
  party_id uuid not null,
  nombre text,
  estado text not null check (estado in ('lista', 'aviso', 'frena')),
  huella text not null,
  fallos text,
  primary key (company_id, noche, party_id)
);
comment on table public.conta_cobro_vigilancia_foto is
  'CB5 · La foto de cada noche: estado de cada ficha según CB1 y la huella de lo que decide el cobro. Sin importes. Solo el servicio.';

alter table public.conta_cobro_vigilancia_config enable row level security;
alter table public.conta_cobro_vigilancia_foto enable row level security;
revoke all on table public.conta_cobro_vigilancia_config from public, anon, authenticated;
revoke all on table public.conta_cobro_vigilancia_foto from public, anon, authenticated;
grant all on table public.conta_cobro_vigilancia_config to service_role;
grant all on table public.conta_cobro_vigilancia_foto to service_role;

-- La empresa de Anny (si esta base la tiene; en staging y en local no hace nada).
insert into public.conta_cobro_vigilancia_config (company_id, account_id, mes, desde, hasta)
select c.id, c.account_id, '2027-01', date '2026-12-22', date '2026-12-29'
  from public.company c
 where c.id::text like 'dc43e21d-%' and c.account_id <> '00000000-0000-0000-0000-000000000001'
on conflict (company_id) do nothing;

create or replace function public.conta_cobro_vigilar(p_noche date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  k record; v_prev date; v_filas jsonb;
  v_fichas int; v_lista int; v_frenan int; v_avisos int; v_cambian int;
  v_txt_frenan text; v_txt_cambian text; v_msg text; v_asunto text; v_id bigint;
  v_vigiladas int := 0; v_enviados int := 0; v_ultima boolean;
begin
  perform pg_advisory_xact_lock(hashtext('cobro_vigilar-' || v_noche::text));
  for k in
    select c.*, coalesce(co.trade_name, co.legal_name) as empresa
      from public.conta_cobro_vigilancia_config c join public.company co on co.id = c.company_id and co.account_id = c.account_id
     where c.activa and v_noche between c.desde and c.hasta
  loop
    v_vigiladas := v_vigiladas + 1;
    begin
    v_ultima := v_noche = k.hasta;
    v_filas := public._conta_cobro_comprobar_filas(k.company_id, k.mes, null);

    -- La foto de esta noche (se rehace si se pasa dos veces).
    delete from public.conta_cobro_vigilancia_foto where company_id = k.company_id and noche = v_noche;
    insert into public.conta_cobro_vigilancia_foto (company_id, account_id, noche, mes, party_id, nombre, estado, huella, fallos)
    select k.company_id, k.account_id, v_noche, k.mes, (x ->> 'party_id')::uuid, x ->> 'nombre', x ->> 'estado',
           md5(concat_ws('|', x ->> 'estado', x ->> 'mes_cent', x ->> 'correo', x ->> 'tipo', x ->> 'retencion',
               x -> 'pagador' ->> 'gc_cliente_id', x -> 'pagador' ->> 'party_id', x -> 'pagador' ->> 'enlace', x -> 'pagador' ->> 'mandato', x -> 'pagador' ->> 'paga_por',
               (select string_agg(cc ->> 'clave', ',' order by cc ->> 'orden') from jsonb_array_elements(x -> 'comprobaciones') cc where not (cc ->> 'ok')::boolean))),
           (select string_agg(cc ->> 'titulo', ' · ' order by (cc ->> 'orden')::int) from jsonb_array_elements(x -> 'comprobaciones') cc
             where not (cc ->> 'ok')::boolean and cc ->> 'nivel' <> 'aviso')
      from jsonb_array_elements(v_filas) x;

    select max(f.noche) into v_prev from public.conta_cobro_vigilancia_foto f where f.company_id = k.company_id and f.noche < v_noche;

    select count(*), count(*) filter (where estado <> 'frena'), count(*) filter (where estado = 'frena'), count(*) filter (where estado = 'aviso')
      into v_fichas, v_lista, v_frenan, v_avisos
      from public.conta_cobro_vigilancia_foto where company_id = k.company_id and noche = v_noche;

    select string_agg(format('• %s: %s', coalesce(f.nombre, 'sin nombre'), coalesce(f.fallos, 'frena')), E'\n' order by f.nombre)
      into v_txt_frenan from public.conta_cobro_vigilancia_foto f where f.company_id = k.company_id and f.noche = v_noche and f.estado = 'frena';

    v_cambian := 0; v_txt_cambian := '';
    if v_prev is not null then
      select count(*), string_agg(format('• %s: %s', coalesce(n.nombre, o.nombre, 'sin nombre'),
               case when o.party_id is null then 'ficha nueva en el mes (' || n.estado || ')'
                    when n.party_id is null then 'ya no tiene cuotas en el mes'
                    when o.estado <> n.estado then 'pasa de ' || o.estado || ' a ' || n.estado
                    else 'sigue ' || n.estado || ' pero ha cambiado algo que decide su cobro' end), E'\n' order by coalesce(n.nombre, o.nombre))
        into v_cambian, v_txt_cambian
        from (select * from public.conta_cobro_vigilancia_foto where company_id = k.company_id and noche = v_noche) n
        full join (select * from public.conta_cobro_vigilancia_foto where company_id = k.company_id and noche = v_prev) o on o.party_id = n.party_id
       where o.party_id is null or n.party_id is null or o.huella <> n.huella;
    end if;

    if v_frenan = 0 and v_cambian = 0 and not v_ultima then continue; end if;

    v_asunto := case when v_frenan > 0 and v_cambian > 0 then format('Cobro de %s (%s): %s frenan y %s cambian', k.empresa, k.mes, v_frenan, v_cambian)
                     when v_frenan > 0 then format('Cobro de %s (%s): %s fichas frenan', k.empresa, k.mes, v_frenan)
                     when v_cambian > 0 then format('Cobro de %s (%s): %s fichas han cambiado', k.empresa, k.mes, v_cambian)
                     else format('Cobro de %s (%s): todo en orden, última noche de control', k.empresa, k.mes) end;
    v_msg := format(E'Control nocturno del cobro de %s para %s (noche del %s): %s fichas, %s pasan (%s de ellas con aviso), %s frenan.\n',
                    k.empresa, k.mes, to_char(v_noche, 'DD/MM/YYYY'), v_fichas, v_lista, v_avisos, v_frenan)
          || case when v_frenan > 0 then E'\nFRENAN (no se numera su nota hasta arreglarlo):\n' || v_txt_frenan || E'\n' else '' end
          || case when v_cambian > 0 then format(E'\nCAMBIOS desde la noche del %s:\n', to_char(v_prev, 'DD/MM/YYYY')) || v_txt_cambian || E'\n' else '' end
          || case when v_prev is null then E'\n(Primera noche: no hay noche anterior con la que comparar.)\n' else '' end
          || case when v_ultima then E'\nEs la última noche de control antes del ciclo.\n' else '' end
          || E'\nLos arreglos de un clic están en «Revisar el cobro» y en la ficha de cada cliente. Este correo es interno: no ha salido nada a clientes.';

    v_id := public.encolar_alerta('cobro_vigilar', v_asunto, v_msg, 'cobro_vigilar-' || k.company_id::text || '-' || to_char(v_noche, 'YYYY-MM-DD'),
                                  interval '20 hours', null, null, null, 'critico');
    if v_id is not null then v_enviados := v_enviados + 1; end if;
    exception when others then
      -- El silencio no es «bien»: si la vara falla, se dice (solo el código del error, nunca su texto).
      v_id := public.encolar_alerta('cobro_vigilar', format('No se pudo vigilar el cobro de %s (%s)', k.empresa, k.mes),
                format(E'El control nocturno del cobro de %s para %s no ha podido pasar esta noche (%s): error %s. Revisa «Revisar el cobro» a mano.', k.empresa, k.mes, to_char(v_noche, 'DD/MM/YYYY'), sqlstate),
                'cobro_vigilar-' || k.company_id::text || '-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
      if v_id is not null then v_enviados := v_enviados + 1; end if;
    end;
  end loop;
  -- Fotos de más de 40 días fuera.
  delete from public.conta_cobro_vigilancia_foto where noche < v_noche - 40;
  -- Pasada la última ventana, el cron se quita solo.
  if not exists (select 1 from public.conta_cobro_vigilancia_config c where c.activa and c.hasta >= v_noche) then
    begin
      if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-cobro-vigilar') then
        perform cron.unschedule('conta-cobro-vigilar');
      end if;
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('noche', v_noche, 'empresas', v_vigiladas, 'correos', v_enviados);
end;
$$;
comment on function public.conta_cobro_vigilar(date) is
  'CB5 · Pasa la comprobación de CB1 sobre las empresas vigiladas esa noche, guarda la foto y manda un correo interno a Julio si algo frena o cambia. Sin importes.';
revoke all on function public.conta_cobro_vigilar(date) from public, anon, authenticated;
grant execute on function public.conta_cobro_vigilar(date) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cobro-vigilar') then perform cron.unschedule('conta-cobro-vigilar'); end if;
    perform cron.schedule('conta-cobro-vigilar', '30 3 * * *', $cron$select public.conta_cobro_vigilar()$cron$);
  end if;
end $$;
