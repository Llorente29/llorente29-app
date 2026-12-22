-- 8kzesm · Prueba (en staging no existen las empresas de Anny ni de QBO): tras la tanda, ninguna de sus filas conserva el texto de antes.
do $$
begin
  if exists (select 1 from public.conta_envio_facturas_ajuste
              where company_id in ('dc43e21d-2992-4eb3-a378-c867f86d6644', '58e574ec-012a-4483-9f5b-3501cc023ba4') and md5(cuerpo) = 'fd7d229336d43e056c29ff61890046ef') then
    raise exception 'conta_envio_facturas_ajuste conserva el texto de usted';
  end if;
end $$;
