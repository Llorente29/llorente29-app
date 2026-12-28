// src/modules/conta/inicio/modulos/InicioDelModulo.tsx
//
// D5 · La ventana de Inicio, con el aspecto nuevo, enseña el Inicio del módulo elegido a la izquierda (nucleo/moduloDelMarco):
// todos con el mismo marco (marco/MarcoInicio). Contabilidad tiene el suyo (cinta360/InicioCinta, con sus avisos).

import type { IdModulo } from '@/modules/conta/nucleo/mapa'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import InicioDespacho from './despacho/InicioDespacho'
import InicioObligaciones from './obligaciones/InicioObligaciones'
import InicioFacturacion from './facturacion/InicioFacturacion'
import InicioLaboral from './laboral/InicioLaboral'
import InicioAdministracion from './administracion/InicioAdministracion'

export default function InicioDelModulo({ modulo, ctx }: { modulo: IdModulo; ctx: Contexto | null }) {
  switch (modulo) {
    case 'despacho': return <InicioDespacho ctx={ctx} />
    case 'impuestos': return <InicioObligaciones ctx={ctx} />
    case 'facturacion': return <InicioFacturacion ctx={ctx} />
    case 'personal': return <InicioLaboral ctx={ctx} />
    case 'administracion': return <InicioAdministracion ctx={ctx} />
    default: return null
  }
}
