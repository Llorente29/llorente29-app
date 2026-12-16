// CRM27 · F1 · Sección «Contratado»: lo que paga (la ficha de cobros de G04, sin duplicar su cálculo).
import { LoQuePaga } from '@/modules/conta/crm/clientes/ficha/LoQuePaga'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionContratado({ ctx }: { ctx: ContextoFicha }) {
  return <LoQuePaga partyId={ctx.partyId} q={ctx.paga} />
}
