# Plantillas del CRM: catálogo de serie para gestoría (anexo, 18/12/2026)

> Anexo de [`plantillas_diseno.md`](plantillas_diseno.md). Julio aprobó el diseño con J1–J12
> tal como estaban recomendados y preguntó: «¿esas serían todas las plantillas? Puede haber
> muchísimas más». Este es el catálogo completo de serie: **152 plantillas** en 11 áreas.
> En el mercado (§4.9 del diseño) aparecen firmadas por Folvy.

## Cómo leerlo

- **Tipo:** **P** proceso (varias tareas en orden), **T** tarea suelta, **R** respuesta de
  correo o WhatsApp, **D** documento.
- **Se activa a:** a quién se le propone sola, según la ficha y sus obligaciones (FD12).
  «A mano» significa que no se activa sola: se lanza desde la ficha o desde un correo.
- **Ancla:** de dónde sale la fecha.
  - Para un modelo, la fecha es **siempre la de `conta_crm_plazo()`**, la que se lee en la
    sede de la AEAT (FD12a). El plazo que pone aquí es **orientativo** y no manda: si cae en
    festivo o fin de semana, o hay prórroga, manda la sede (J9).
  - Las anclas en días hábiles cuentan los festivos según J4.
- **Pasos:** en una línea, separados por «›». Lo que va entre corchetes es condicional.
- **Tanda:** **P2** es la primera, la del calendario fiscal. **Después** son las tandas
  siguientes, por orden de uso esperado. Las estimaciones de uso son para una gestoría tipo de
  300 clientes: unos 170 autónomos, 120 sociedades y 10 de otras formas, y un tercio de ellos
  con trabajadores.
- **Textos legales:** Folvy **no redacta derecho** (J3). Esto incluye la hoja de encargo, el
  mandato, los escritos a la AEAT, los recursos y los contratos. Las plantillas **D** traen la
  estructura y las variables. El texto lo pone Julio, o lo deja «pendiente de texto del
  despacho», y no se puede generar hasta que lo tenga.

### Resumen

| Área | Plantillas | En P2 | Después |
|---|---|---|---|
| 1 · Fiscal | 38 | 20 | 18 |
| 2 · Contable | 9 | 5 | 4 |
| 3 · Laboral | 20 | 9 | 11 |
| 4 · Mercantil | 13 | 2 | 11 |
| 5 · Clientes | 11 | 7 | 4 |
| 6 · Renta y patrimonio | 9 | 4 | 5 |
| 7 · Certificados y notificaciones | 8 | 5 | 3 |
| 8 · Cobranza | 7 | 4 | 3 |
| 9 · Comunicaciones (respuestas tipo) | 16 | 10 | 6 |
| 10 · Documentos | 11 | 3 | 8 |
| 11 · Inspección y requerimientos | 10 | 3 | 7 |
| **Total** | **152** | **72** | **80** |

Por tipo: 94 procesos, 28 tareas, 19 respuestas y 11 documentos.

---

## 1 · Fiscal

**Periódicos**

| # | Plantilla | Tipo | Se activa a | Ancla (orientativa) | Pasos | Tanda |
|---|---|---|---|---|---|---|
| F01 | IVA trimestral (303) | P | Con el 303 trimestral | Plazo AEAT: día 20 del mes siguiente; el 4T, 30 de enero | Pedir documentación (fin de periodo +5 hábiles) › Contabilizar (plazo −8 hábiles) › Revisar y cuadrar › [Revisar la prorrata] › Mandar el borrador (plazo −3 hábiles) › Presentar y archivar | P2 |
| F02 | IVA mensual (303, SII o devolución mensual) | P | Con el 303 mensual | Plazo AEAT del mes | Comprobar los envíos del SII › Contabilizar › Revisar › Borrador › Presentar | P2 |
| F03 | Retenciones de trabajo y profesionales (111) | P | Con el 111 | Plazo AEAT: día 20 del mes siguiente al trimestre o al mes | Cuadrar nóminas y facturas de profesionales › Borrador › Presentar › Archivar | P2 |
| F04 | Retenciones de alquileres (115) | P | Con el 115 | Plazo AEAT: día 20 | Comprobar los recibos del alquiler › Calcular › Presentar | P2 |
| F05 | Retenciones del capital mobiliario (123) | P | Con el 123 | Plazo AEAT: día 20 | Comprobar dividendos e intereses pagados › Calcular › Presentar | P2 |
| F06 | Pago fraccionado en estimación directa (130) | P | Autónomo con el 130 | Plazo AEAT: día 20; el 4T, 30 de enero | Pedir ingresos y gastos › Contabilizar › Calcular › Borrador › Presentar | P2 |
| F07 | Pago fraccionado en módulos (131) | P | Autónomo con el 131 | Plazo AEAT: día 20; el 4T, 30 de enero | Comprobar los módulos y si ha habido cambios › Calcular › Presentar | P2 |
| F08 | Pagos fraccionados de Sociedades (202) | P | Sociedad con el 202 | Plazo AEAT: 20 de abril, octubre y diciembre | Elegir la modalidad (cuota o base) › Calcular › Borrador › Presentar | P2 |
| F09 | Retenciones a no residentes (216) | P | Con el 216 | Plazo AEAT: día 20 | Identificar los pagos a no residentes › Comprobar el convenio › Calcular › Presentar | Después |
| F10 | Operaciones intracomunitarias (349) | P | Con el 349 | Plazo AEAT: día 20 (el 4T, 30 de enero) | Cruzar con el 303 › Comprobar los NIF-IVA en el VIES › Presentar | P2 |
| F11 | Ventanilla única OSS (369) | P | Con el 369 | Plazo AEAT: último día del mes siguiente al trimestre | Ventas a consumidores de la UE por país › Calcular › Presentar | Después |
| F12 | Rentas de no residentes sin establecimiento (210) | P | Cliente no residente | Rentas: el trimestre siguiente; imputación de inmuebles: hasta el 31/12 del año siguiente | Pedir los datos del inmueble y de los ingresos › Calcular › Presentar › Mandar el justificante | Después |

**Anuales e informativos**

| # | Plantilla | Tipo | Se activa a | Ancla (orientativa) | Pasos | Tanda |
|---|---|---|---|---|---|---|
| F13 | Resumen anual de IVA (390) | P | Con el 303, si no está exonerado | Plazo AEAT: 30 de enero | Cuadrar los cuatro 303 › Presentar | P2 |
| F14 | Resumen anual de retenciones del trabajo (190) | P | Con el 111 | Plazo AEAT: 31 de enero | Cuadrar con los 111 › Comprobar perceptores y claves › Presentar › Certificados de retenciones a los trabajadores | P2 |
| F15 | Resumen anual de alquileres (180) | P | Con el 115 | Plazo AEAT: 31 de enero | Cuadrar con los 115 › Presentar › Certificado al arrendador | P2 |
| F16 | Resumen anual del capital mobiliario (193) | P | Con el 123 | Plazo AEAT: 31 de enero | Cuadrar con los 123 › Presentar › Certificados a los perceptores | P2 |
| F17 | Resumen anual de no residentes (296) | P | Con el 216 | Plazo AEAT: 31 de enero | Cuadrar con los 216 › Presentar | Después |
| F18 | Operaciones con terceros (347) | P | Con el 347 | Plazo AEAT: febrero | Sacar los terceros de más de 3.005,06 € › Cartas de conformidad a clientes y proveedores › Corregir las diferencias › Presentar | P2 |
| F19 | Impuesto sobre Sociedades (200) | P | Sociedad | Plazo AEAT: 25 días naturales tras 6 meses del cierre | Cierre contable hecho (dependencia de C01) › Ajustes extracontables › Bases negativas y deducciones › Borrador al cliente › Presentar › Archivar | P2 |
| F20 | Operaciones vinculadas (232) | P | Sociedad con operaciones vinculadas en la ficha | Plazo AEAT: el mes siguiente a los 10 meses del cierre | Identificar las operaciones y los importes › Comprobar los umbrales › Presentar | Después |
| F21 | Bienes en el extranjero (720) | P | Cliente con bienes fuera (campo de la ficha) | Plazo AEAT: 31 de marzo | Pedir saldos y valores a 31/12 › Comprobar si hay que volver a declarar › Presentar | Después |
| F22 | Monedas virtuales en el extranjero (721) | P | Cliente con criptomonedas fuera (campo de la ficha) | Plazo AEAT: 31 de marzo | Pedir los saldos a 31/12 › Valorar › Presentar | Después |
| F23 | Entidades en atribución de rentas (184) | P | Comunidad de bienes o sociedad civil | Plazo AEAT: 31 de enero | Repartir las rentas entre comuneros › Presentar › Comunicar a cada comunero | P2 |
| F24 | Cuotas de guardería (233) | T | Cliente con centro de educación infantil (campo) | Plazo AEAT: enero | Pedir el listado de alumnos y cuotas › Presentar | Después |
| F25 | Donativos recibidos (182) | P | Fundación o asociación | Plazo AEAT: 31 de enero | Pedir el listado de donantes › Comprobar los NIF › Presentar › Certificados a los donantes | Después |

**Censales y de una vez**

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| F26 | Alta censal (036/037) | P | A mano, o desde «Alta de autónomo» | Antes de empezar la actividad | Datos y epígrafe › Régimen de IVA e IRPF › Presentar › Mandar el justificante › Poner las obligaciones en la ficha (FD12) | P2 |
| F27 | Cambio censal (036/037) | P | A mano: cambio de domicilio, actividad, régimen o representante | Un mes desde el cambio | Qué cambia › Presentar › Actualizar la ficha y las obligaciones | P2 |
| F28 | Baja censal (036/037) | P | A mano, o desde «Baja de cliente» | Un mes desde el cese | Último trimestre › Presentar la baja › Quitar las obligaciones en la ficha | P2 |
| F29 | IAE: alta o variación (840) | P | Cliente obligado (cifra de negocio, o actividad no exenta) | Un mes desde el inicio o la variación | Comprobar si está exento › Epígrafe y elementos › Presentar | Después |
| F30 | IAE: comunicar la cifra de negocios (848) | T | Sociedad con cifra de negocios de más de 1 M€ | Plazo AEAT del año | Comprobar la cifra › Presentar | Después |
| F31 | Inscripción en el REDEME | P | A mano | Noviembre, para el año siguiente | Valorar si conviene › Presentar el 036 › Pasar el 303 a mensual en la ficha | Después |
| F32 | Opción o renuncia a un régimen (módulos, recargo de equivalencia, prorrata especial, criterio de caja) | P | A mano; recordatorio a los que están en módulos | Diciembre, para el año siguiente | Simular las dos opciones › Decidir con el cliente › Presentar | Después |
| F33 | Alta en el SII | P | Cliente con el 303 mensual | Antes del periodo en que empieza | Configurar el envío › Probar › Cambiar a mensual en la ficha | Después |
| F34 | Solicitud de devolución o seguimiento de una devolución | T | Cuando un 303, 200 o 100 sale a devolver | Presentación +60 días | Comprobar si ha llegado › [Llamar o escribir a la AEAT] › Avisar al cliente | P2 |
| F35 | Comunicación de la cuenta bancaria para devoluciones | T | A mano | — | Comprobar la titularidad › Comunicar en la sede › Guardar el justificante | Después |
| F36 | Impuesto de transmisiones patrimoniales (600) | P | A mano: compra de un inmueble o vehículo de segunda mano | Plazo de la comunidad autónoma desde el documento | Pedir la escritura o el contrato › Valorar › Presentar en la comunidad › Llevar al registro o a Tráfico | Después |
| F37 | Plusvalía municipal | P | A mano: venta, herencia o donación de un inmueble urbano | Plazo del ayuntamiento | Pedir las escrituras › Calcular por los dos métodos › Presentar en el ayuntamiento | Después |
| F38 | Sucesiones y donaciones (650/651) | P | A mano | Sucesiones: 6 meses desde el fallecimiento; donaciones: el plazo de la comunidad | Herederos y documentos › Inventario y valoración › [Pedir prórroga] › Autoliquidar › Cambiar las titularidades | Después |

## 2 · Contable

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| C01 | Cierre contable anual | P | Sociedad, y autónomo en estimación directa normal | Cierre del ejercicio (de la ficha) | Pedir extractos a 31/12 › Puntear bancos › Amortizaciones › Periodificaciones › Existencias › Provisiones › Regularizar el IVA › Impuesto sobre Sociedades › Asiento de cierre | P2 |
| C02 | Cuentas anuales: formular, aprobar y depositar | P | Sociedad | Formular: 3 meses tras el cierre; aprobar: 6 meses; depositar: 1 mes tras aprobar | Formular › Firmas de los administradores › Convocar la junta (M10) › Acta de aprobación › Depositar en el Registro Mercantil › Archivar el justificante | P2 |
| C03 | Legalización de libros | P | Sociedad | 4 meses tras el cierre | Libro diario › Inventarios y cuentas anuales › Actas › Socios › Presentar en el Registro Mercantil | P2 |
| C04 | Contabilidad mensual | P | Cliente con contabilidad mensual (servicio en la ficha) | Día 15 del mes siguiente | Pedir documentación › Contabilizar › Conciliar bancos › Mandar el resumen al cliente | P2 |
| C05 | Libros registro de autónomos | T | Autónomo en estimación directa | Con el 130 | Ingresos › Gastos › Bienes de inversión | P2 |
| C06 | Revisión trimestral de saldos | T | Sociedad | Fin del trimestre +30 días | Clientes y proveedores › Bancos › Hacienda Pública › Seguridad Social | Después |
| C07 | Saldos de apertura del cliente nuevo | T | Desde «Alta de cliente nuevo» o «Cambio de asesoría» | Alta +15 días | Balance de cierre de la asesoría anterior › Cargar › Cuadrar | Después |
| C08 | Inventario de existencias | T | Cliente con existencias (campo de la ficha) | Cierre −5 hábiles | Pedir el inventario › Valorar › Contabilizar | Después |
| C09 | Informe de gestión o cuadro de mando al cliente | T | Cliente con este servicio contratado | Trimestral, fin del trimestre +30 días | Sacar las cifras › Comentarlas › Mandarlas | Después |

## 3 · Laboral

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| L01 | Alta de trabajador | P | A mano, o desde una respuesta «Voy a contratar» | Antes de empezar a trabajar | Pedir DNI o NIE, NAF y cuenta › Modelo 145 › Contrato › Alta en la Seguridad Social › Comunicar el contrato › Mandar la documentación al trabajador | P2 |
| L02 | Baja de trabajador | P | A mano | Baja: 3 días naturales desde el cese | Causa y fecha › Finiquito (L04) › Baja en la Seguridad Social › Certificado de empresa (L09) › Mandar la documentación | P2 |
| L03 | Nóminas del mes | P | Cliente con trabajadores | Último día hábil del mes | Pedir incidencias (día 20) › Calcular nóminas › Mandar al cliente › Archivar | P2 |
| L04 | Finiquito | P | Desde «Baja de trabajador» | Fecha de la baja | Vacaciones pendientes › Partes proporcionales › [Indemnización] › Documento › Firma | P2 |
| L05 | Seguros sociales: liquidación y cotización (RLC y RNT) | P | Cliente con trabajadores | Último día del mes siguiente | Comprobar el cálculo › Confirmar la liquidación › Cargo o pago › Mandar los recibos | P2 |
| L06 | Prórroga, conversión o fin de contrato | T | Contrato temporal con fecha de fin (ficha del trabajador) | Fin del contrato −15 días | Preguntar al cliente qué quiere hacer › [Prórroga, conversión o preaviso] › Comunicar | P2 |
| L07 | Incapacidad temporal: baja, confirmación y alta | P | A mano: cuando llega el parte | Parte recibido | Registrar el parte › Datos a la Seguridad Social › Ajustar la nómina › Seguir las confirmaciones › Alta | P2 |
| L08 | Accidente de trabajo | P | A mano | Comunicar en el plazo de Delt@ | Datos del accidente › Parte en Delt@ › Seguir la baja como L07 | Después |
| L09 | Certificado de empresa | T | Desde «Baja de trabajador» | Baja +10 días | Generar en Certific@2 › Mandarlo al trabajador | P2 |
| L10 | ERTE | P | A mano | Según su tramitación | Causa y personas afectadas › Periodo de consultas › Comunicar a la autoridad laboral › Alta en la Seguridad Social › Nóminas en ERTE › Fin y desafectación | Después |
| L11 | Despido | P | A mano | Fecha del despido | Causa › Carta de despido (texto del despacho) › Indemnización › Baja › Finiquito | Después |
| L12 | Calendario laboral del año | T | Cliente con trabajadores | Diciembre, para el año siguiente | Festivos nacionales, autonómicos y locales › Horario › Mandar para colgar | Después |
| L13 | Revisión salarial por convenio | P | Cliente con trabajadores, cuando se publican las tablas de su convenio | Publicación de las tablas | Tablas nuevas › Recalcular › [Atrasos] › Avisar al cliente | Después |
| L14 | Certificados de retenciones a trabajadores | T | Desde «Resumen anual de retenciones (190)» | Antes de la campaña de renta | Generar › Mandar a cada trabajador | Después |
| L15 | Vacaciones y registro de jornada | R | A mano | — | Recordar al cliente el registro de jornada y el calendario de vacaciones | Después |
| L16 | Maternidad, paternidad y cuidado del menor | P | A mano | Fecha del nacimiento o adopción | Solicitud a la Seguridad Social › Ajustar la nómina › Vuelta al trabajo | Después |
| L17 | Bonificaciones y subvenciones a la contratación | T | Desde «Alta de trabajador» | Alta +5 días | Comprobar si encaja una bonificación › Aplicarla › Controlar que se mantienen los requisitos | Después |
| L18 | Alta de empresa en la Seguridad Social (código de cuenta de cotización) | P | Cliente que contrata por primera vez | Antes del primer alta | Pedir el CCC › Elegir mutua › Prevención de riesgos › Calendario laboral | P2 |
| L19 | Autónomo: alta, cambio de base y baja en el RETA | P | Autónomo | Alta antes de empezar; cambio de base, en los plazos del año | Alta › [Tarifa plana] › Cambiar la base según el rendimiento previsto › Regularización anual | Después |
| L20 | Pluriactividad y regularización de cuotas de autónomos | T | Autónomo con la regularización comunicada | Cuando llega la resolución | Revisar la resolución › Explicársela al cliente › [Recurrir] | Después |

## 4 · Mercantil

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| M01 | Constitución de sociedad | P | A mano | — | Denominación › Cuenta y capital › Estatutos › Notaría › NIF provisional › ITP-AJD › Registro Mercantil › NIF definitivo › Alta censal (F26) | P2 |
| M02 | Ampliación o reducción de capital | P | A mano | Acuerdo de la junta | Acuerdo › Certificación › Notaría › [ITP-AJD] › Registro Mercantil › Libro de socios | Después |
| M03 | Cambio de administrador | P | A mano | Acuerdo | Acuerdo y aceptación › Notaría › Registro Mercantil › Cambio censal (F27) › Certificados y apoderamientos (N01, N02) | P2 |
| M04 | Cambio de domicilio social | P | A mano | Acuerdo | Acuerdo › Notaría › Registro Mercantil › Cambio censal › Avisar a bancos y proveedores | Después |
| M05 | Cambio de objeto social o de denominación | P | A mano | Acuerdo | Acuerdo › Notaría › Registro Mercantil › Cambio censal | Después |
| M06 | Transmisión de participaciones | P | A mano | Fecha de la compraventa | Derecho de adquisición preferente › Notaría › Libro de socios › [Ganancia patrimonial en la renta] | Después |
| M07 | Disolución y liquidación | P | A mano | Acuerdo | Acuerdo de disolución › Balance de liquidación › Notaría › Registro Mercantil › Último Impuesto sobre Sociedades › Bajas censales | Después |
| M08 | Poderes: otorgar o revocar | P | A mano | — | Alcance del poder › Notaría › Registro Mercantil | Después |
| M09 | Nombramiento o renovación del auditor | T | Sociedad obligada a auditar (campo de la ficha) | Antes del cierre del primer ejercicio que audita | Acuerdo › Registro Mercantil | Después |
| M10 | Junta general ordinaria | P | Sociedad | Dentro de los 6 meses del cierre | Convocatoria › Documentación para los socios › Celebración › Acta › Libro de actas | Después |
| M11 | Libro de actas y libro de socios al día | T | Sociedad | Anual, con C03 | Pasar las actas del año › Anotar los cambios de socios | Después |
| M12 | Titularidad real | P | Sociedad, con el depósito de cuentas o cuando cambia | Con C02, o un mes desde el cambio | Identificar a los titulares reales › Declaración con el depósito de cuentas › Guardar la prueba | Después |
| M13 | Transformación, fusión o escisión | P | A mano | Acuerdo | Proyecto › Acuerdos › Publicaciones › Notaría › Registro Mercantil › Censales | Después |

## 5 · Clientes

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| K01 | Alta de cliente nuevo | P | Al firmarse la hoja de encargo (§2.5-9 del diseño) | Firma | Firmar la hoja de encargo › Identificación y blanqueo (K06) › Apoderamientos (N02) › Pedir documentación › Obligaciones en la ficha › Primera revisión › Llamada de bienvenida | P2 |
| K02 | Cambio de asesoría | P | A mano | Alta | Documentación de la asesoría anterior › Saldos de apertura (C07) › Calendario fiscal › Primer trimestre completo (las de serie de hoy) | P2 |
| K03 | Alta de autónomo | P | A mano | — | Datos › Alta censal (F26) › RETA (L19) › Explicar las obligaciones | P2 |
| K04 | Baja de cliente | P | A mano | Fecha de baja | Último trimestre › Revocar apoderamientos › Entregar la documentación › Quitar obligaciones › Cerrar la cobranza › Carta de baja (D07) | P2 |
| K05 | Onboarding: los 90 primeros días | P | Desde «Alta de cliente nuevo» | Alta | Llamada a los 7 días › Revisar el primer trimestre › Encuesta a los 90 días | Después |
| K06 | Identificación y diligencia debida (blanqueo de capitales) | P | Cliente nuevo, y revisión periódica según su riesgo | Alta; revisión según riesgo | Identificar al cliente y al titular real › Actividad y origen de fondos › Valorar el riesgo › Guardar las pruebas › Fecha de la próxima revisión | P2 |
| K07 | Encargo de tratamiento (RGPD) | T | Cliente nuevo | Alta | Firmar el encargo de tratamiento (D04) › Guardarlo | P2 |
| K08 | Revisión anual del cliente | P | Todos | Aniversario del alta | Servicios contratados y precio › Obligaciones al día › Documentos requeridos caducados (FD14) › Riesgo de blanqueo › Propuesta de mejora | Después |
| K09 | Revisión anual de tarifas | P | Todos | Diciembre | Calcular la tarifa nueva › Carta de cambio de tarifas (D08) › Actualizar los recibos | P2 |
| K10 | Presupuesto o propuesta a un posible cliente | P | Ficha de posible cliente | Contacto +2 hábiles | Reunión › Propuesta › Seguimiento a los 5 días › Ganado o perdido | Después |
| K11 | Encuesta de satisfacción | T | Todos, una vez al año | Aniversario +30 días | Mandar la encuesta › Leer las respuestas › Llamar si es baja | Después |

## 6 · Renta y patrimonio

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| R01 | Campaña de renta (100) | P | Cliente con la renta encargada | Plazo de la orden ministerial del año; sin publicar: «Plazo sin publicar» | Pedir datos y documentos (inicio de campaña) › Descargar los datos fiscales › Preparar › Borrador al cliente › Conformidad › Presentar › Justificante | P2 |
| R02 | Renta con actividad económica | P | Autónomo | Como R01 | R01 › Cuadrar con los 130 o 131 › Rendimiento de la actividad | P2 |
| R03 | Renta conjunta o individual (simular las dos) | T | Matrimonio en la ficha | Dentro de R01 | Simular las dos › Elegir la mejor | P2 |
| R04 | Impuesto sobre el Patrimonio (714) | P | Cliente con patrimonio por encima del umbral (campo) | Como R01 | Valorar los bienes a 31/12 › Comprobar la comunidad › Presentar | Después |
| R05 | Impuesto de solidaridad de las grandes fortunas | P | Desde R04, si supera su umbral | Como R01 | Calcular › Presentar | Después |
| R06 | Deducciones autonómicas | T | Dentro de R01 | — | Repasar las de la comunidad del cliente | Después |
| R07 | Ganancia patrimonial: venta de inmueble o de acciones | T | A mano, o al saberlo por un correo | Venta | Pedir la escritura de compra y la de venta › Calcular › Apuntarlo para la renta | P2 |
| R08 | Renta de un fallecido | P | A mano | Como R01 | Herederos › Datos fiscales › Presentar | Después |
| R09 | Pedir los datos fiscales y el borrador al cliente | R | Dentro de R01 | Inicio de la campaña | Respuesta con el enlace al portal | Después |

## 7 · Certificados y notificaciones

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| N01 | Renovar el certificado digital | T | Cliente con certificado en la ficha | Caducidad −30 días | Avisar al cliente › Pedir la renovación › Instalar › Actualizar la caducidad en la ficha | P2 |
| N02 | Apoderamiento en la AEAT: alta o revocación | P | Cliente nuevo o baja | Alta o baja | Otorgar o revocar en la sede › Comprobar que aparece › Guardar el justificante | P2 |
| N03 | Autorización RED de la Seguridad Social | P | Cliente con trabajadores | Alta | Asignar el CCC a la autorización RED del despacho › Comprobar | P2 |
| N04 | Revisar las notificaciones electrónicas (DEHú y Seguridad Social) | T | Todos los clientes con notificaciones al despacho | Todos los días hábiles | Abrir las nuevas › Guardarlas en la ficha › Crear la tarea que toque (área 11) | P2 |
| N05 | Notificación recibida: qué hacer | P | Al llegar una notificación | Notificación +1 hábil | Leer › Clasificar (requerimiento, propuesta, sanción, embargo, informativa) › Avisar al cliente › Lanzar el proceso del área 11 | P2 |
| N06 | Representación ante la Seguridad Social, la DGT o el ayuntamiento | T | A mano | — | Pedir la autorización al cliente › Registrarla | Después |
| N07 | Alta en notificaciones electrónicas voluntarias | T | Autónomo que no está obligado | Alta | Explicárselo › Alta › Avisos al despacho | Después |
| N08 | Comprobar los certificados de estar al corriente | T | Cliente que contrata con la Administración (campo) | Caducidad −15 días | Pedir el de la AEAT y el de la Seguridad Social › Mandarlos | Después |

## 8 · Cobranza

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| B01 | Cobranza fin de mes | P | Ya existe (CBV1); pasa a ser de serie | Fin de mes | Los pasos de la cobranza viva de hoy | P2 |
| B02 | Recibo devuelto | P | Al devolverse un recibo SEPA | Devolución +1 hábil | Llamar o escribir (B05) › Volver a girar o cobrar por transferencia › Apuntar el gasto de devolución | P2 |
| B03 | Segundo aviso y carta de reclamación | P | Deuda de más de 60 días | Vencimiento +60 días | Segundo aviso › Carta de reclamación (salida desde Recibos y cobros, decisión del 18/12) › Llamada | P2 |
| B04 | Plan de pagos | P | A mano | Acuerdo | Calendario de plazos › Confirmar por escrito › Seguir cada plazo | Después |
| B05 | Recordatorio amable de pago | R | Recibo vencido | Vencimiento +5 días | Respuesta de correo y WhatsApp | P2 |
| B06 | Suspender el servicio por impago | P | A mano, con la regla de suspensión del CRM | Decisión | Aviso previo › Suspender › Reactivar al pagar | Después |
| B07 | Mandato SEPA nuevo o cambio de cuenta | T | Cliente nuevo o cambio de cuenta | Alta o cambio | Firmar el mandato (D03) › Actualizar la cuenta de cobro | Después |

## 9 · Comunicaciones (respuestas tipo)

Todas son **R**. Se ofrecen en la bandeja con «/» y por la situación (§6.1 del diseño).

| # | Plantilla | Cuándo | Variables principales | Tanda |
|---|---|---|---|---|
| X01 | Pedir la documentación del trimestre | Paso 1 del 303, 130 o 131 | `{{modelo}}`, `{{periodo.nombre}}`, `{{paso.vence}}`, `{{plazo.fecha}}` | P2 |
| X02 | Recordatorio: faltan documentos | La petición FD14 sigue abierta | `{{documentos.faltan}}` | P2 |
| X03 | Borrador del modelo para revisar | Paso «Mandar el borrador» | `{{modelo}}`, `{{resultado.importe}}`, `{{resultado.tipo}}` (a ingresar, a devolver, a compensar) | P2 |
| X04 | Presentado: justificante y cargo | Al presentar | `{{modelo}}`, `{{resultado.importe}}`, `{{cargo.fecha}}` | P2 |
| X05 | Bienvenida al despacho | Alta de cliente | `{{responsable.fiscal.nombre}}`, `{{portal.enlace}}` | P2 |
| X06 | Le hemos recibido la documentación | Al subir al portal | `{{documentos.recibidos}}` | P2 |
| X07 | Cita o llamada | A mano | `{{pregunta:Día y hora}}` | P2 |
| X08 | Fuera de la oficina o festivo | Automática fuera de horario | `{{horario.vuelta}}` | Después |
| X09 | Notificación de la AEAT recibida: tranquilidad y pasos | Desde N05 | `{{notificacion.tipo}}`, `{{notificacion.plazo}}` | P2 |
| X10 | Pedir conformidad de la renta | R01, paso «Conformidad» | `{{resultado.importe}}`, `{{resultado.tipo}}` | P2 |
| X11 | Tarifa nueva para el año que viene | K09 | `{{tarifa.nueva}}`, `{{tarifa.desde}}` | Después |
| X12 | Voy a contratar a alguien: qué necesitamos | El cliente lo anuncia | Lista de L01 | P2 |
| X13 | Nómina del mes enviada | L03 | `{{mes}}`, `{{nominas.n}}` | Después |
| X14 | Cambio de una ley que le afecta | A mano, a un grupo de clientes | `{{pregunta:Qué cambia}}` | Después |
| X15 | Recordatorio de un plazo propio del cliente (ITV, seguros, licencias) | Campo de fecha de la ficha | `{{campo.fecha}}` | Después |
| X16 | Felicitación de fin de año | Diciembre | `{{contacto.nombre}}` | Después |

## 10 · Documentos

Todas son **D**. **Ningún texto legal lo redacta Folvy** (J3). La plantilla trae la
estructura, las variables, la numeración y quién firma. El texto lo pone el despacho.

| # | Plantilla | Firma | Se genera desde | Variables principales | Tanda |
|---|---|---|---|---|---|
| D01 | Hoja de encargo profesional | Cliente (por rol) | K01 | Cliente, servicios, honorarios, responsable, fecha | P2 |
| D02 | Autorización de representación ante la AEAT o la Seguridad Social | Cliente o administrador | N02, N06 | Representante, ámbito, vigencia | Después |
| D03 | Mandato SEPA | Titular de la cuenta | B07 | Acreedor, deudor, cuenta, referencia del mandato | P2 |
| D04 | Encargo de tratamiento de datos (RGPD) | Cliente | K07 | Responsable, encargado, finalidad | P2 |
| D05 | Carta de bienvenida | No | K01 | Responsables por área, portal, calendario | Después |
| D06 | Carta de petición de documentación del cierre | No | C01 | Lista de lo que se necesita, fecha límite | Después |
| D07 | Carta de baja y entrega de documentación | Cliente (acuse) | K04 | Último trimestre, documentos entregados | Después |
| D08 | Carta de cambio de tarifas | No | K09 | Tarifa vieja y nueva, desde cuándo | Después |
| D09 | Escrito de contestación a un requerimiento | Cliente o representante | I01 | Número del requerimiento, documentos aportados | Después |
| D10 | Recurso de reposición o reclamación | Cliente o representante | I04, I05 | Acto recurrido, fecha de notificación | Después |
| D11 | Solicitud de aplazamiento o fraccionamiento | Cliente | I06 | Deuda, plazos propuestos, garantía | Después |

## 11 · Inspección y requerimientos

Los plazos son los que dice **la propia notificación**. La tarea los toma de ella al
registrarla (N05), con el aviso «Confirmar el plazo leyendo la notificación».

| # | Plantilla | Tipo | Se activa a | Ancla | Pasos | Tanda |
|---|---|---|---|---|---|---|
| I01 | Contestar un requerimiento de información o documentación | P | Desde N05 | Plazo de la notificación | Leer qué pide › Pedírselo al cliente (paso «Pedir al cliente») › Preparar › Escrito (D09) › Presentar en el registro electrónico › Guardar el justificante | P2 |
| I02 | Comprobación limitada: alegaciones a la propuesta | P | Desde N05 | Plazo de la notificación | Analizar la propuesta › Reunión con el cliente › Alegaciones › Presentar › Esperar la liquidación | P2 |
| I03 | Liquidación provisional recibida | P | Desde N05 | Plazo de la notificación | ¿Conforme? › [Pagar o aplazar (I06)] › [Recurrir (I04)] | P2 |
| I04 | Recurso de reposición | P | Desde I03 o una sanción | Plazo de la notificación | Fundamentos (texto del despacho) › Escrito (D10) › Presentar › Seguir la resolución | Después |
| I05 | Reclamación económico-administrativa | P | Desde I04 desestimado, o directa | Plazo de la notificación | Escrito (D10) › Presentar › Alegaciones cuando se abra el plazo › Seguir la resolución | Después |
| I06 | Aplazamiento o fraccionamiento de deuda | P | Desde I03, o un modelo a ingresar sin fondos | Antes de que acabe el periodo voluntario | Comprobar si hace falta garantía › Solicitud (D11) › Seguir la resolución › Controlar cada plazo | Después |
| I07 | Expediente sancionador | P | Desde N05 | Plazo de la notificación | Analizar › ¿Conforme con reducción? › [Alegaciones] › Pagar o recurrir | Después |
| I08 | Providencia de apremio o embargo | P | Desde N05 | Plazo de la notificación | Avisar al cliente ya › Pagar o pedir aplazamiento › [Recurso contra la providencia] › Levantar el embargo | Después |
| I09 | Comprobación de valores | P | Desde N05 | Plazo de la notificación | Analizar la valoración › [Tasación pericial contradictoria] › Alegar o recurrir | Después |
| I10 | Procedimiento de inspección | P | A mano | Comunicación de inicio | Reunión con el cliente › Documentación por diligencias › Seguir cada comparecencia › Acta › Alegaciones › Liquidación | Después |

---

## Por qué estas van en P2

P2 lleva 72 plantillas, y son las que una gestoría de 300 clientes usa **cada mes o cada
trimestre**:
- el calendario fiscal de sociedades y autónomos;
- el cierre y las cuentas;
- las nóminas, las altas y las bajas;
- el alta, la baja y el cambio de asesoría;
- la renta;
- las notificaciones y los requerimientos más comunes;
- las respuestas que salen todas las semanas.

**Lo que se deja para después** se usa unas pocas veces al año o solo con algunos clientes:
no residentes, OSS, inspección, mercantil salvo la constitución y el cambio de
administrador, ERTE, sucesiones.

**Cuántos procesos lanza en un año:** con la mezcla de clientes de «Cómo leerlo», el
calendario fiscal de P2 lanza **unos 3.800 al año**. Las cifras más altas son el 303
(280 clientes × 4 = 1.120), los fraccionados del 130 y el 131 (unos 600), el 111 (400), el 202
(360) y los anuales de enero (unos 600). Las nóminas suman **unos 1.200** más. Por eso J1
(proponer antes de crear) y la llave contra duplicados del diseño (§4.3) son
imprescindibles.

## Lo que este anexo no hace

- **No fija plazos.** Los pone `conta_crm_plazo()` desde la sede (FD12a) o la notificación.
  Lo que dice aquí es orientativo.
- **No redacta textos legales** (J3). Las plantillas **D** salen «pendientes de texto del
  despacho» hasta que Julio ponga el suyo.
- **No decide qué servicios presta el despacho.** Al adoptar el paquete de serie, el despacho
  apaga lo que no hace, por ejemplo laboral o mercantil. Nada se activa a un cliente sin el
  dato de la ficha que lo justifica.
