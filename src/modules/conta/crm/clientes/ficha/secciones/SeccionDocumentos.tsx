// CRM27 · F1 · Sección «Documentos». FD1: con la piel común. Sin documentos hoy: una línea, sin botón que no hace nada
// (los documentos requeridos y pedirlos al cliente son FD14).
import { Tarjeta, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionDocumentos({ ctx }: { ctx: ContextoFicha }) {
  void ctx
  return (
    <Tarjeta titulo="Documentos" etiqueta="Documentos del cliente">
      <VacioConAccion texto="Este cliente aún no tiene documentos en Sumied." />
    </Tarjeta>
  )
}
