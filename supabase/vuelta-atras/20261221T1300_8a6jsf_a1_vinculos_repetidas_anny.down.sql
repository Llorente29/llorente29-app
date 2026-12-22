-- supabase/vuelta-atras/20261221T1300_8a6jsf_a1_vinculos_repetidas_anny.down.sql
-- A1b · La vuelta atrás: los 3 vínculos de Anny vuelven a la segunda clave de ERP10 (62, 45 y 287), como los dejó SYN1 el 17/12.
-- cambia: public.conta_erp10_vinculo · prueba: supabase/staging/sql/20261221_a1_vinculos_repetidas_prueba.sql
set local lock_timeout = '20s';
update public.conta_erp10_vinculo v set numero = x.viejo, cambiado_en = now()
  from (values ('84ff1883-aec6-493c-b56c-03d5acc241bc'::uuid, 55, 62), ('9e7cee52-22e7-4f64-9db8-ebac0393b0d5'::uuid, 11, 45),
               ('539602c0-3fc5-4160-ae9b-4a4f1f1364f8'::uuid, 274, 287)) x(id, nuevo, viejo)
 where v.id = x.id and v.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and v.numero = x.nuevo
   and not exists (select 1 from public.conta_erp10_vinculo w where w.company_id = v.company_id and w.modo = v.modo and w.clase = v.clase
                     and w.ejercicio = v.ejercicio and w.actividad = v.actividad and w.numero = x.viejo);
