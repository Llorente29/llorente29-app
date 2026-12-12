-- supabase/migrations/20261212T1749_f3e_clientes_erp10_cada_noche.sql
--
-- F3e (12/12) · Los clientes de ERP10, leídos cada noche. Hasta hoy la copia de clientes de ERP10 (conta_cegid_cliente)
-- solo se leía a mano: la de QBO era del 03/12 (último código, el 1274) y tres clientes que ya existen en ERP10 salían en
-- «Facturar el mes» como «sin código de cliente».
--
-- SOLO AÑADE: una función nueva (conta_cegid_clientes_despertar) y un trabajo de pg_cron nuevo (conta-cegid-clientes-noche).
-- No cambia ninguna tabla ni ninguna función que exista. Nada en el camino del pedido.
--
-- Cada hora en el minuto 40, y solo hace algo a las 04 de Madrid (04:40, después de la lectura de GoCardless de las
-- 04:17): por cada empresa con su código de ERP10 (conector «diezrec», alcance empresa, conectada) en una cuenta con las
-- claves (alcance cuenta), pide a la función conta-cegid-clientes-noche que lea la LISTA de clientes de ERP10 (solo lee
-- ERP10; en Sumied, solo conta_cegid_cliente). Con el secreto del servidor (cron_secret del Vault), como las demás lecturas
-- de cada noche.

create or replace function public.conta_cegid_clientes_despertar()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_secreto text; r record; n integer := 0;
begin
  if extract(hour from (now() at time zone 'Europe/Madrid')) <> 4 then return 0; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then
    raise exception 'Falta cron_secret en el Vault: no se pueden leer los clientes de ERP10 de cada noche.' using errcode = '55000';
  end if;
  for r in
    select s.account_id, s.company_id
      from public.account_connector s
      join public.connector k on k.id = s.connector_id and k.code = 'diezrec'
     where s.scope = 'company' and s.company_id is not null and s.status = 'connected'
       and coalesce(btrim(s.external_account_id), '') <> ''
       and exists (select 1 from public.account_connector a where a.account_id = s.account_id and a.connector_id = s.connector_id and a.scope = 'account')
     order by s.account_id, s.company_id
  loop
    perform net.http_post(url := public._project_url() || '/functions/v1/conta-cegid-clientes-noche',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
      body := jsonb_build_object('company_id', r.company_id, 'por', 'cada_noche'), timeout_milliseconds := 150000);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.conta_cegid_clientes_despertar() from public, anon, authenticated;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-cegid-clientes-noche') then perform cron.unschedule('conta-cegid-clientes-noche'); end if;
    perform cron.schedule('conta-cegid-clientes-noche', '40 * * * *', $cron$select public.conta_cegid_clientes_despertar()$cron$);
  end if;
end $$;
