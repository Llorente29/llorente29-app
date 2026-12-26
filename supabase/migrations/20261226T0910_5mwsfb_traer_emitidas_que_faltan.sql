-- supabase/migrations/20261226T0910_5mwsfb_traer_emitidas_que_faltan.sql
-- PER1 · EL PERMISO PARA LAS 44 EMITIDAS QUE FALTAN DE DOS AUTÓNOMOS (Julio, 26/12: «no se pueden quedar pendientes»). Están en ERP10 y el alta no las
-- metió: 43 del 3T de 2025 en uno (llevan un suplido en un grupo que no computa; se admiten desde DIF10) y una anulada, a 0 €, del 2T de 2026 en el
-- otro. Los dos van por su id, sin nombres; en una base donde no están no hace nada.
-- AÑADE dos permisos, solo de emitidas (caducan a los diez días) y pide a la traída sola una lectura entera de esos dos. Ninguna factura entra aquí: las mete después la
-- traída sola, una a una y con sus frenos. ERP10 solo se lee.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261226T0910_5mwsfb_traer_emitidas_que_faltan.down.sql

insert into public.conta_erp10_traida_libros_permiso (company_id, account_id, ejercicio, trimestre, quien_nombre, motivo)
select c.id, c.account_id, x.ejercicio, x.trimestre, 'Julio, 26/12', 'Emitidas que están en ERP10 y el alta no metió en Sumied.'
  from (values ('1f5ee5d6-0638-4b8c-9517-da64948dfed5'::uuid, 2025, 3), ('2de41f64-e423-4efb-9ec8-b1537c47a732'::uuid, 2026, 2)) x(company_id, ejercicio, trimestre)
  join public.company c on c.id = x.company_id
on conflict (company_id, ejercicio, trimestre) do nothing;

update public.conta_erp10_traida_libros t set entera_en = null
 where exists (select 1 from public.conta_erp10_traida_libros_permiso x where x.company_id = t.company_id and x.hasta > now());
update public.conta_erp10_traida_libros_doc d set mirado_en = null
 where d.estado = 'retenido' and public._conta_traida_libros_permiso(d.company_id, d.fecha, d.tipo);
