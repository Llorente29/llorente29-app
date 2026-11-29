# Respuesta 4 al R23 · para la sesión X (29/11/2026)

Empieza el PR siguiente desde `main`, con lo que tienes en `claude/r23d-suplidos-relacion`.

## 1. Suplidos: la cuenta (decidido por Julio)

Así asienta QBO las facturas con suplidos en su contabilidad de 2025, que ya está en Sumied (`journal_entry` y `journal_line` de QBO INTEGRITY):

| Cuenta | Debe | Haber |
|---|---:|---:|
| 430 + código del cliente | total | |
| 70500000 | | base |
| 47700021 | | IVA |
| **521000NN «Suplidos <cliente o trámite>»** | | **el suplido** |

Ejemplos reales:
- 2025/1/2984: suplido de 571,60 € a la 52100077 «Suplidos QUALITY CONTROL VIDA DIEZ BM, SL».
- 2025/1/2983: 768,66 € a la 52100076 «CONSTITUCION DE SOCIEDADES PAISA SOLUCION, SL».

En esa 521, QBO carga lo que paga por el cliente (notaría, registro…). La factura la deja a cero.

**Lo que haces en Sumied:**
- El suplido va al haber de la 521 de ese cliente.
- Si el cliente tiene más de una 521 con saldo, se usa la que tiene el saldo deudor que cuadra con el suplido. Si no se puede saber, sale en pantalla para que alguien la elija, con su saldo.
- Si no tiene ninguna, se abre la siguiente libre de la 5210, con el nombre «Suplidos <nombre del cliente>».
- Nunca a la genérica 52100000 sin que alguien la elija.
- En la factura y en el PDF, la línea «Suplidos» va sin IVA y fuera de la base, como en el R22e (`r22/suplidos.ts`). El total sigue siendo lo cobrado, al céntimo.

## 2. En este PR o en el siguiente: los puntos B y C de la respuesta 2 (no cambian)

**B. La lista de QBO del R22, con el número y la fecha de verdad de cada factura emitida.**
- Lo que entre al resolver pendientes va a la misma lista.

**C. La relación de cobros y facturas del mes.**
- Cada cobro acaba en un solo sitio:
  - factura nueva, con su número;
  - factura que ya existía, con su número;
  - cobro pendiente de aplicar;
  - no es un cobro de un cliente (queda fuera).
- No se emite si factura nueva + factura que ya existía + cobro pendiente de aplicar no dan lo cobrado, al céntimo.
- Arriba, una línea: «Cobrado X · con factura Y · pendiente de aplicar Z · diferencia 0,00». En rojo si la diferencia no es 0.
- Se descarga en Excel y en PDF:
  - una línea por cobro, con fecha, vía, cliente, importe y número de factura o motivo;
  - se guarda con su fecha y no se puede cambiar.

## 3. Pruebas

- **Unitarias:**
  - una factura con suplido, con su asiento;
  - un cliente con una 521 que cuadra;
  - un cliente con dos 521, que obliga a elegir;
  - un cliente sin ninguna 521, que abre la siguiente libre.
- **Staging en ROLLBACK:** emitir una factura con suplido.
- **e2e:** el PDF con la línea «Suplidos», y la relación.

## 4. Al terminar

En verde, termina el turno y di en una línea el commit y si lleva tanda. El ensayo y el real los lanza Claude, con el sí de Julio.
