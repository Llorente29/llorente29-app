// src/modules/conta/notificaciones/cliente/carta.ts
//
// CAR1 · Una notificación contada en sencillo para el cliente: qué ha llegado, si es grave, qué plazo hay y quién se ocupa. Se escribe con lo
// que consta en el buzón y, si Sumied ya ha leído el documento, con lo que pide; sin inventar importes ni prometer resultados. Es un borrador: lo revisa una persona y Sumied no lo envía.
import { diaMadrid, fecha } from '@/modules/conta/certificados/modelo'
import type { Notificacion } from '../modelo'
import { euros, type DatosLectura } from '../respuesta/modelo'

interface Explicacion { que: string; grave: string }
/** Por tipo. «otra» no supone nada: el tipo no dice de qué va. */
const TIPO: Record<string, Explicacion> = {
  requerimiento: { que: 'Es un requerimiento: el organismo pide información o documentos para comprobar algo. No quiere decir que hayas hecho nada mal.', grave: 'No es grave si se contesta a tiempo. No contestar puede acabar en una sanción.' },
  propuesta_liquidacion: { que: 'Es una propuesta de liquidación: el organismo ha hecho sus cuentas y propone un resultado distinto. Todavía no es definitivo y se puede responder.', grave: 'Hay que mirarla con cuidado, porque ahora es cuando se puede explicar lo que no esté bien.' },
  inicio_comprobacion: { que: 'Es el inicio de una comprobación: van a revisar una declaración o un periodo concreto.', grave: 'No quiere decir que haya un error, pero hay que atenderla bien desde el principio.' },
  liquidacion: { que: 'Es una liquidación: el organismo ha decidido una cantidad. Se puede pagar o recurrir dentro del plazo.', grave: 'Es importante, porque dejar pasar el plazo puede añadir recargos.' },
  sancion: { que: 'Es una notificación sobre una sanción. Hay que leer si es una propuesta o ya es definitiva, porque las opciones cambian.', grave: 'Es importante. Estudiaremos si se puede reducir o recurrir.' },
  providencia_apremio: { que: 'Es una providencia de apremio: reclaman una deuda que consta sin pagar en su plazo, y suele llevar un recargo.', grave: 'Es urgente, porque el recargo puede subir si pasa el tiempo. Si ya lo pagaste, busca el justificante y dínoslo.' },
  embargo: { que: 'Es una notificación de embargo. Puede ser por una deuda tuya, o una orden para que retengas dinero que debes a otra persona, como un proveedor o un trabajador.', grave: 'Es urgente. Si tienes un pago pendiente con quien aparece en ella, no lo hagas hasta que hablemos.' },
}
const OTRA: Explicacion = { que: 'Todavía tenemos que ver qué piden exactamente.', grave: 'Te diremos si es importante en cuanto la hayamos revisado.' }

function situacion(n: Notificacion): string {
  if (n.estado === 'contestada') return `Ya la contestamos el ${fecha(n.contestada_at)}. Si el organismo responde, te avisaremos.`
  if (n.estado === 'archivada') return 'La hemos revisado y no hay que hacer nada más.'
  if (n.estado === 'abierta') return n.plazo_hasta ? `Ya la hemos abierto. El plazo termina el ${fecha(n.plazo_hasta)}.` : 'Ya la hemos abierto y no consta ningún plazo para contestar.'
  if (n.estado === 'caducada') return `Pasó el plazo para abrirla, que era el ${fecha(diaMadrid(new Date(n.abrir_hasta)))}, y se da por notificada. Estamos mirando qué plazo queda.`
  if (n.estado === 'por_revisar') return 'Estamos mirando qué plazo hay.'
  return `Todavía no se ha abierto. Se puede abrir hasta el ${fecha(diaMadrid(new Date(n.abrir_hasta)))}, y el plazo para contestar empieza ese día o cuando se abra.`
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «1T» y «03» no los entiende todo el mundo. */
const periodo = (p: string): string => /^[1-4]T$/.test(p) ? `${p[0]}.º trimestre` : MESES[Number(p) - 1] ?? p

/** Lo leído en el documento, tal cual consta. Un importe no se da por debido: puede ser lo declarado o lo que se discute. */
function leido(l: DatosLectura): string[] {
  const cuando = [l.periodos.map(periodo).join(', '), l.ejercicio].filter(Boolean).join(' de '), sobre = [l.impuesto, cuando].filter(Boolean).join(', ')
  return [
    ...(sobre ? [`A qué se refiere. ${sobre}.`] : []),
    ...(l.pide.length ? [`Qué piden.\n${l.pide.map((x) => `- ${x}`).join('\n')}`] : []),
    ...(l.importes.length ? [`Importes que aparecen. No quiere decir que haya que pagarlos; te lo explicaremos.\n${l.importes.map((x) => `- ${x.concepto}: ${euros(x.importe)}`).join('\n')}`] : []),
  ]
}

export function redactarCarta(n: Notificacion, l: DatosLectura | null = null): string {
  const t = TIPO[n.tipo] ?? (l?.pide.length ? { ...OTRA, que: 'Ya la hemos leído y abajo tienes lo que piden.' } : OTRA), cerrada = n.estado === 'contestada' || n.estado === 'archivada'
  return [
    `Hola, ${n.cliente ?? ''}:`,
    `Ha llegado una notificación de ${n.organismo}, con el asunto «${n.asunto}».`,
    `Qué es. ${t.que}`,
    ...(l && !cerrada ? leido(l) : []),
    ...(cerrada ? [] : [`Si es grave. ${t.grave}`]),
    `Cómo está. ${situacion(n)}`,
    `Qué tienes que hacer. ${cerrada ? 'Nada.' : n.tipo === 'embargo' ? 'No pagues a quien aparece en ella hasta que hablemos. Si necesitamos algo más, te lo pediremos.' : 'De momento, nada. Si necesitamos algún documento, te lo pediremos.'}`,
    n.responsable ? `Se ocupa ${n.responsable}. Pregúntale cualquier duda.` : 'Se ocupa el despacho. Pregúntanos cualquier duda.',
  ].join('\n\n')
}
