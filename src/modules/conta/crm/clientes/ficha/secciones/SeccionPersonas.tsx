// CRM27 · F1 · Sección «Personas y empresas»: el panel de relaciones de hoy.
import { relaciones } from '@/modules/conta/crm/clientes/ficha/modelo'
import { PanelRelaciones } from '@/modules/conta/crm/clientes/relaciones/PanelRelaciones'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export default function SeccionPersonas({ ctx }: { ctx: ContextoFicha }) {
  const d = ctx.datos
  return <PanelRelaciones cuenta={ctx.cuenta} partyId={ctx.partyId} delCrm={relaciones(ctx.partyId, d.fuentes, d.duplicados, d.nombres)} />
}
