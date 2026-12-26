-- Vuelta atrás de la 1900 (FRC4): los abonos de proveedor de QBO, apagados como estaban. Los que ya hayan entrado en ERP10 se quedan.
update public.conta_erp10_salida_empresa set abonos_solos = false where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and abonos_solos;
