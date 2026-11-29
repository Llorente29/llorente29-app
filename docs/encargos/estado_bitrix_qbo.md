# Estado del Bitrix24 de QBO: lo que se ha tocado y está pendiente de encender

Este documento es para que nadie olvide lo que está apagado y por qué. Quien cambie algo de lo que se describe aquí lo apunta aquí mismo, con la fecha.

## Embudo «Impagados» (categoría 22) · 29/11/2026, 20:40 · lo hizo Claude con el usuario administrador, con el sí de Julio

| Qué | Antes | Ahora | Por qué |
|---|---|---|---|
| Correo al cliente en «Comenta que está pagado» (asunto «Aviso recibido – Factura N.º …») | Activo | **Desactivado** | No debe salir ningún correo a un cliente hasta que Julio encienda el recobro |
| Correo al cliente en «Pagado» | Activo | **Desactivado** | Por el mismo motivo |
| Disparador «Seguimiento del código QR / pago» | Llevaba la negociación a «Comenta que está pagado» | Lleva a **«Pagado»** | Si el cliente paga, la negociación va a «Pagado», no a la etapa que significa «dice que ha pagado» |
| «Envío de aviso»: agregar producto y crear el enlace de pago | Activo | Sin cambios | No manda nada al cliente: solo crea el enlace |
| «Comenta que está pagado»: crear una tarea para el responsable | Activa | Sin cambios | Es interna |

**No se ha creado** la regla que manda el enlace de pago al cliente en «Envío de aviso». Su texto lo tienen que aprobar Julio y QBO, porque es un mensaje a clientes. Se crea, desactivada, cuando se retome el R24.

## Para encender el recobro (cuando Julio lo decida)

1. Julio y QBO aprueban el texto del aviso: enlace de pago, recibo y recargo de 2,00 €, cada 3 días y como mucho 3 avisos (regla de QBO del 26/11).
2. Se crea la regla del aviso en «Envío de aviso» y se vuelven a activar los dos correos de arriba, revisando antes su texto.
3. Sumied crea las negociaciones en «Impagados» (R24), con el interruptor «Reclamar solo» encendido por Julio. La primera vez, con un solo cliente.

## Otros embudos

En «Pago prospecto» (7) y «Pagos por enlace» (6) no se ha tocado nada.
