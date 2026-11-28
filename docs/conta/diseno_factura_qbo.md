# Diseño de la factura de QBO y Anny (Sumied)

**Estado:** maqueta guardada el 25/11/2026. Julio todavía no ha decidido si este es el modelo definitivo.

## Decidido con Julio el 25/11
- **Logo de QBO:** obligatorio. De momento se usa **el original de QBO**, sacado del PDF de la factura 2026/1/27.
- **Cabecera:**
  - logo a la izquierda, a 128 px (unos 34 mm);
  - en el centro, «Factura», el número y la fecha de emisión;
  - a la derecha, el código QR de Verifactu solo si la empresa usa Verifactu. **QBO, desde el 28/11, no lo usa: sin QR ni leyenda VERI*FACTU.**
- **Datos del emisor:** nombre, NIF, dirección, teléfono y correo. El teléfono y el correo van **solo arriba**.
- **Etiquetas:** no hay etiqueta «Emite». El recuadro del cliente lleva la etiqueta «Cliente» y la línea «Código cliente».
- **Mes:** **no** hay franja «Cuota de noviembre…». El mes va en cada línea, por ejemplo «Gestoría mensual · noviembre 2026».
- **Gestión laboral:**
  - una fila de grupo, «Gestión laboral · mes», sin importes;
  - debajo, **una línea por trabajador**, con sangría: nombre, cantidad 1, precio e importe;
  - más de 10 trabajadores pasan a una hoja aparte.
- **Pago:**
  - sin barra en medio de la factura;
  - a la izquierda de los totales, «Forma de pago» con «Domiciliación bancaria SEPA» y el IBAN oculto (por ejemplo, ES•• •••• •••• •••• •••• ••34);
  - el IBAN oculto empieza por el **país real de la cuenta** (hay mandatos BE y DE);
  - todos los mandatos de GoCardless son sepa_core.
- **Bajo el total:** «Pagado el dd/mm/aaaa −importe» y «Pendiente de pago 0,00 €». Arriba **no** hay etiqueta «Pagada».
- **Otras formas de pago:**
  - transferencia: «Transferencia bancaria», sin segunda línea;
  - transferencia sin pagar: «Forma de pago: transferencia a» y el IBAN de QBO;
  - tarjeta o efectivo: solo el nombre.
- **Retención de Anny:** IRPF 15 %, en negativo, entre el IVA y el total.
- **Pie:**
  - datos registrales (pendientes de QBO);
  - cláusula RGPD corta y estándar, pendiente de que QBO la valide;
  - «Página 1 de 1».
  - **No** lleva «Dudas sobre esta factura».

## Pendiente
- **De QBO:** datos del Registro Mercantil, visto bueno a la cláusula RGPD.
- **Logo de QBO en las facturas de Anny:** sin decidir.
