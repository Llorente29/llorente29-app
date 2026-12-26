-- cambia: _acc_trabaja_en_folvy · prueba: supabase/staging/sql/20261227_y8mn2l_lse1b_pantallas_prueba.sql
-- autorizo: 20261227T0030_y8mn2l_lse1b_pantallas_por_empresa.sql (camino del pedido por nombre, `_acc_`; Julio, plan laboral aprobado 26/12 19:53; 19/12 17:58: los hilos aplican solos).
--
-- LSE1b · LABORAL · las pantallas trabajan con la empresa abierta (spec: /mnt/project-files/laboral/LAB_especificacion.md).
--   · AÑADE `lab_import_lote_empresa`: el lote del historial de Cegid recién guardado es de la empresa abierta.
--   · CAMBIA el cuerpo de `_acc_trabaja_en_folvy` (misma firma): lo que distingue a Folvy es la CUENTA, no que haya
--     trabajadores. Una cuenta con `accounts.product_brand` es solo de Sumied: sus trabajadores y centros no cuentan como
--     Folvy, y se le puede seguir poniendo límites a quien está en ella. Quien tiene ficha de trabajador, igual que antes.
--     Medido en producción (26/12): 19 personas activas, 9 sí antes y 9 sí después, ninguna cambia.
set local lock_timeout = '10s';

select public._respaldar_funcion('public._acc_trabaja_en_folvy(uuid)', '20261227T0030_y8mn2l_lse1b_pantallas_por_empresa');

create or replace function public._acc_trabaja_en_folvy(p_user_id uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select exists (select 1 from public.user_profiles up where up.user_id = p_user_id and up.employee_id is not null)
      or exists (select 1 from public.user_profiles up
                  join public.accounts a on a.id = up.account_id and a.product_brand is null
                 where up.user_id = p_user_id
                   and (exists (select 1 from public.employees e where e.account_id = a.id)
                        or exists (select 1 from public.locations l where l.account_id = a.id)))
$$;
revoke all on function public._acc_trabaja_en_folvy(uuid) from public, anon, authenticated;

create or replace function public.lab_import_lote_empresa(p_lote uuid, p_company uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_lote public.lab_import_lote;
begin
  select * into v_lote from public.lab_import_lote where id = p_lote;
  if v_lote.id is null or p_company is null or not public.current_user_is_admin_of(v_lote.account_id)
     or not public._acc_ve_empresa(p_company)
     or not exists (select 1 from public.company c where c.id = p_company and c.account_id = v_lote.account_id) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'Ese lote o esa empresa no son tuyos.';
  end if;
  if v_lote.company_id is null then
    update public.lab_import_lote set company_id = p_company where id = p_lote;
  elsif v_lote.company_id <> p_company then
    raise exception 'LOTE_DE_OTRA_EMPRESA' using errcode = '22023', hint = 'Ese fichero ya se importó en otra empresa.';
  end if;
end $$;
revoke all on function public.lab_import_lote_empresa(uuid, uuid) from public, anon;
grant execute on function public.lab_import_lote_empresa(uuid, uuid) to authenticated;
