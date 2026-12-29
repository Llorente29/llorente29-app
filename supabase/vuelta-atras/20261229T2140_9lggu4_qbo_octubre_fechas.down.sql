-- Vuelta atrás de la 20261229T2140: quita las fechas pedidas que aún no se han hecho. Las hechas ya están igual en ERP10 y en Sumied, y se quedan.
delete from public.conta_erp10_fecha where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and porque = 'Claude (cerrar octubre, encargo de Julio del 29/12)' and estado <> 'hecha';
