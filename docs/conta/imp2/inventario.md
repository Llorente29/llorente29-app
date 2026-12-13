# IMP2 · Inventario de tablas de la «Exportación empresa» de ERP10

13/12/2026. Medido en las dos muestras del 05/12 (SDMEST, 109 tablas; SDMCON, 246),
**solo leyendo y en el espacio de trabajo**: ni una fila de ellas va al repositorio
(T11). La misma clasificación vive en el código (`supabase/functions/_shared/erp10Inventario.ts`)
y sale al importar: cada tabla **con filas** del fichero se enseña con lo que es y
si entra; la que Sumied no trae, en rojo con su porqué; una que no está en la lista
y no parece un modelo, «sin clasificar», en rojo.

Leyenda de «Sumied»: **Entraba** (A01) · **Entra ahora** (IMP2) · **No se copia**
(configuración o catálogo de ERP10: Sumied tiene el suyo) · **Modelo** (un modelo
presentado o su cálculo: Sumied calcula y presenta los suyos) · **No se trae** (datos
del cliente sin sitio aún en Sumied: rojo si trae filas).

## Estimación (SDMEST, tablas `E<código>nnn`)

| Tabla | Filas en la muestra | Qué guarda | Sumied | Por qué / cómo |
|---|---|---|---|---|
| 001 | 5 | Datos de la aplicación y gestión documental (RUTINT, GDOC, GDEMP, GDING, GDGAS, CONDOC) | No se copia | Son de la instalación de ERP10. En la muestra, **todas vacías**: no apuntan a ningún PDF |
| 002 | 2 | Actividades (número, epígrafe, fechas, grupos por defecto) | **Entra ahora** | `conta_importar_empresa_erp10_actividades`: la que ya tiene ese número de ERP10, la única viva con su epígrafe (se ata) o una nueva con su número |
| 003 | 0 | Comuneros o partícipes | No se trae | Sumied no lleva aún el reparto entre comuneros |
| 004 / 005 | 29 / 9 | Grupos de gastos y de ingresos | No se copia | Son los de `conta_grupo_estimacion`, los mismos códigos (comprobado: 01–29 y 01–09) |
| 006 | 1 | El titular | Entraba | Alta de la empresa |
| 008, 013, 039 | 0 | Tablas auxiliares | No se copia | Sin medir (vacías) |
| 009 | 0 | Facturas emitidas | **Entra ahora** | `conta_estimacion_emitida` (no son facturas de Sumied: ni numeración ni Verifactu); casada con la `customer_invoice` del mismo número y total si ya existe |
| 010 | 10 | Facturas recibidas | **Entra ahora** | Por `recibidaCorta` y `conta_estimacion_traer_erp10` del REC1, guardadas. Los tipos de I.V.A. 5 a 8 del fichero se añaden (la API da 4) |
| 011 / 111 | 0 / 0 | Clientes | **Entra ahora** | Subcuenta 430 + ficha de tercero, como los proveedores |
| 012 / 112 | 0 / 3 | Proveedores | Entraba (112) · Entra ahora (012) | Subcuenta 400 + ficha; dan el nombre y el N.I.F. a las recibidas que los traen vacíos (en la muestra, todas) |
| 016 / 017 | 0 | Bienes de inversión y su amortización | No se trae | Sumied no tiene fichas de inmovilizado; la amortización va en los grupos 22/23 |
| 018 | 0 | Nóminas | No se trae | Van en los gastos de los grupos 04 y 08 |
| 019 | 9 | Otros gastos | **Entra ahora** | Por `conta_estimacion_traer_erp10` (REC1) |
| 023 | 0 | Existencias por mes | No se trae | La variación va en los grupos 02 de gastos y 09 de ingresos |
| 024 | 0 | Otros ingresos | **Entra ahora** | `conta_estimacion_traer_erp10_ingresos` → `conta_otro_movimiento` |
| 027 | 1 | Bancos | Entraba | |
| 038 | 0 | Tipos de I.V.A. y retención | No se copia | Sumied tiene los suyos |
| 040 | 1 | Pagos y cobros de los documentos | **Entra ahora** (tipo 4) | La fila de la muestra es de tipo 4 y es de un otro gasto (mismo año, actividad, número e importe): pone su fecha de pago. Los demás tipos no se han visto con datos: se cuentan y salen en rojo, no se aplican |
| 048 / 049 | 0 | Bienes de inversión a efectos de I.V.A. | No se trae | Igual que 016 |
| 054 / 055 | 0 | Resúmenes anual y trimestral | Modelo | Los calcula Sumied de los libros |
| 086, 092 | 0 | Apuntes sueltos y datos mensuales por actividad | No se trae | Sin medir: si traen filas, salen en rojo |
| 087 | 0 | Prorrata | No se copia | Sin medir |
| 144 | 0 | Agenda | No se copia | |
| 271 / 272 / 273 | 0 | Facturas del facturador de ERP10 | No se trae | Su apunte en el libro es la 009, que sí entra |
| 699 | 1 | Versión | No se copia | Se lee en la cabecera |
| Resto (007, 014, 015, 020–022, 025, 026, 028–036, 043, 045–047, 050–053, 056, 059–062, 071, 075, 076, 078, 079, 081, 082, 090, 091, 145, 146, 192–194, 200–202, 206, 305, 402–424, 432, 433, 444, 445, 609) | 0 | Modelos de Hacienda (130, 131, 303, 390, 347, 349, 190, 180, 184, SII…): casillas, envíos, CSV | Modelo | Sumied calcula y presenta los suyos; lo presentado está en la AEAT. **Ojo:** el 130 del 2.º trimestre en adelante necesita lo pagado en los anteriores del año (ver «Dudas») |

## Contabilidad (SDMCON, tablas `C<código>nnn`)

| Tabla | Filas en la muestra | Qué guarda | Sumied | Por qué / cómo |
|---|---|---|---|---|
| 004, 019 | 5, 4 | Tablas auxiliares (diarios, conceptos) | No se copia | |
| 009 | 1.462 | Asientos predefinidos / contrapartidas | No se copia | Plantillas de ERP10 |
| 012 | 65 | Datos de la empresa y parámetros | Entraba | |
| 020 | 3 | Ejercicios | Entraba | |
| 033 | 1 | Administradores y representantes | No se copia | Van en la ficha a mano |
| 049 | 3 | Actividades (epígrafe, CNAE, fechas) | **Entra ahora** | La misma función que en estimación |
| 067, 401 | 2, 1 | Series de facturas, tipos de I.V.A. | No se copia | |
| 411 / 412 / 413 / 449 | 7 / 62 / 714 / 593 | Plan general (grupos, subgrupos, cuentas, plantilla) | No se copia | Sumied tiene su plan |
| 415 | 660 | Subcuentas | Entraba | Las de terceros, con N.I.F. y de bancos (54 en la muestra) |
| 527 | 1 | Bancos | Entraba | |
| 699 | 1 | Versión | No se copia | |
| 007 | 0 | Asientos | Entraba | **Sin medir con datos**: la muestra no tiene movimientos |
| 006, 112, 076, 027, 145 | 0 | Registro de facturas (cabecera con I.V.A.), datos SII/Verifactu, cobros y pagos, cartera | No se trae | Sus asientos sí (007). Falta probarlo con un fichero real (abajo) |
| 051 / 052 / 053 / 055 / 057 | 0 | Inmovilizado y amortizaciones | No se trae | Sumied no tiene fichas de inmovilizado; la amortización está en los asientos |
| 021–024 | 0 | Saldos por periodo | Modelo | Los saca Sumied de los asientos |
| 025, 078, 080 | 0 | Analítica | No se trae | La analítica de ERP10 aún no se trae |
| 031, 042 | 0 | Caja y extractos del banco | No se trae | Los movimientos llegan por la conexión del banco |
| 011, 371, 372 | 0 | Nóminas | No se trae | Van en sus asientos |
| 100 | 0 | Cierre del ejercicio | No se trae | El cierre está en los asientos de cierre y apertura |
| 5xx (503–694) | 0 | Las mismas tablas de estimación dentro de la contabilidad | Sin clasificar si traen filas | No se han visto con datos |
| Resto | 0 | Modelos (CAS…, TIPDEC, CSV), libros legalizados, cuentas anuales, IS, titularidad real, agenda… | Modelo / No se copia | Por sus columnas; lo desconocido con filas sale «sin clasificar», en rojo |

## Lo que haría falta para una sociedad con movimientos

1. **Un .zip real de una sociedad con asientos y facturas** (SDMCON, en SQLite). Con él:
   - medir la 007 de verdad (EJE, SER, COD, LIN, CTA, DEB, HAB, FEC, CONTRA, JUS): que
     `apuntesDeContabilidad` la junta bien y que `convertirAsiento` no rechaza series
     fuera de 1, 2, 3, 4 y 9 (las de `SERIES_FOLVY`);
   - comprobar con la comprobación que ya sale en pantalla: asientos del fichero contra
     Sumied por su clave (ejercicio/serie/documento), con el porqué de cada rechazo;
   - medir la 006 (registro de facturas: BIVA1–4, PIVA, CIVA, CTACLI, NOMCLI, CIFCLI, FAC,
     TOTFAC…) y la 112/076/027, y decidir con Julio si el registro de facturas de una
     sociedad entra en `supplier_invoice` / `customer_invoice` o solo como libro de I.V.A.
2. **Inmovilizado** (051/052): Sumied no tiene dónde guardarlo. Encargo propio.
3. **Ejercicios cerrados**: entran sus asientos (apertura, regularización y cierre
   incluidos); el «ejercicio cerrado» como estado de Sumied no se marca. Falta probarlo.
