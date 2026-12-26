// src/modules/conta/renta/mesa/guia.ts
//
// REN6 · La guía de Renta: quién es potencial y quién está confirmado, qué sabe ya Sumied de cada cliente, qué toca con cada renta y el plan de
// la campaña. Todo se decide aquí, sin red ni pantalla (tests/unit/modules/conta/renta/guia.test.ts). Reglas de la casa:
//   · lo que sale de una ficha se propone con su origen; quien lleva la renta lo da por bueno;
//   · lo que Sumied no puede hacer (traer los datos fiscales de Hacienda) se dice, no se promete.
import type { ColumnaEmbudo, PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'
import type { CandidatoPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import { comunidadDe, nombreComunidad } from './comunidades'
import type { Candidato, PersonaRenta, RentaMesa } from './modelo'
import { porRevisar, type ResumenEnlace } from './papeles'
import { estadoVisto, type Visto } from '@/modules/conta/renta/visto/modelo'

export interface AnoAntes { estado: string; modalidad: 'individual' | 'conjunta'; resultado_cents: number | null; /** Las que declaró; solo si viene del modelo 100. */ casas?: number }
/** Una fila de conta_renta_sabe. */
export interface Sabe {
  declaracion_id: string; confirmada_at: string | null; nacimiento: string | null; nacimiento_ficha: string | null; provincia: string | null; codigo_postal: string | null
  conyuges: string[]; sociedades: { nombre: string; papel: 'socio' | 'administrador' | 'admin_socio'; porcentaje: number | null }[]
  ano_antes: AnoAntes | null; origenes: Record<string, number>; apoderado: boolean
}
/** Una fila de conta_renta_conocidos: quién repite. El último año que se le facturó una renta y la del año anterior, si está guardada. Cliente nulo: sin ficha en Sumied. */
export interface Conocido { cliente: string | null; nombre: string; factura: number | null; anterior: AnoAntes | null }
/** Lo que hace falta de una pre-renta para guiar. */
export interface PreGuia { resultado_cents: number | null; vieja: boolean }

// ── Potencial o confirmado ──
export type Situacion = 'confirmado' | 'potencial' | 'no'
/** Confirmado si alguien lo marcó, o si la renta ya pasó del primer paso: a quien no la quiere no se le pide la documentación. */
export function situacionDe(paso: PasoEmbudo, primero: PasoEmbudo | undefined, confirmada: boolean): Situacion {
  if (paso.cierre === 'perdido') return 'no'
  return confirmada || paso.cierre === 'ganado' || (!!primero && paso.orden > primero.orden) ? 'confirmado' : 'potencial'
}
export type Fuerza = 'casi_seguro' | 'posible' | 'lejano'
export interface ClienteRenta {
  cliente: string | null; nombre: string; declaracion: string | null; ficha: string | null; situacion: Situacion; fuerza: Fuerza; porque: string[]
  libros: boolean; pre: PreGuia | null; sabe: Sabe | null; responsableId: string | null; paso: PasoEmbudo | null
  /** La del año anterior, si se conoce. */
  anterior: AnoAntes | null
}
const porqueDe = (c: Candidato, ejercicio: number, k: Conocido | undefined) => [
  c.el_ano_antes || k?.anterior ? `La de ${ejercicio - 1} la hicisteis aquí` : null,
  k?.factura ? (k.factura === ejercicio ? `Se le facturó la renta en ${k.factura}` : `Se le facturó en ${k.factura} y no en ${ejercicio}`) : null,
  c.solo_renta ? 'Es cliente solo de Renta' : null, c.renta_erp10 ? 'Marcado para Renta en ERP10' : null,
  c.autonomo ? 'Autónomo del despacho' : null, c.socio ? 'Socio o administrador de un cliente' : null, c.activo ? null : 'Sin cliente activo',
].filter((x): x is string => !!x)
const fuerzaDe = (c: Candidato, ejercicio: number, k: Conocido | undefined): Fuerza => (k?.factura === ejercicio || k?.anterior || c.el_ano_antes || c.solo_renta || c.renta_erp10 ? 'casi_seguro' : k?.factura || (c.activo && (c.autonomo || c.socio)) ? 'posible' : 'lejano')

export interface Mirado {
  cols: readonly ColumnaEmbudo[]; rentas: readonly RentaMesa[]; sabe: ReadonlyMap<string, Sabe>; prerentas: ReadonlyMap<string, PreGuia>
  candidatos: readonly Candidato[]; conocidos: readonly Conocido[]; autonomos: readonly CandidatoPrerenta[]; ejercicio: number
}
const pasoDe = (cols: readonly ColumnaEmbudo[], r: RentaMesa): PasoEmbudo | undefined => cols.find((c) => c.paso.id === r.paso_id)?.paso ?? cols[0]?.paso
const primeroDe = (cols: readonly ColumnaEmbudo[]) => cols.find((c) => !c.paso.cierre)?.paso

/** Todos los clientes de la campaña, uno por persona: los que tienen renta abierta y los que se podría. Nadie se queda fuera (regla 7). */
export function clientesDe(m: Mirado): ClienteRenta[] {
  const orden: Record<Fuerza, number> = { casi_seguro: 0, posible: 1, lejano: 2 }
  const conLibros = new Set(m.autonomos.filter((a) => !a.noSePuede).map((a) => a.cliente))
  // Quien repite y no sale entre los candidatos (sin estado de cliente ni empresa) también se le puede hacer.
  const salen = new Set(m.candidatos.map((c) => c.cliente))
  const sueltos = m.conocidos.flatMap((f): Candidato[] => (!f.cliente || salen.has(f.cliente) ? [] : [{
    cliente: f.cliente, nombre: f.nombre, nif: null, activo: false, solo_renta: false, renta_erp10: false, autonomo: false, socio: false, el_ano_antes: false, responsable_id: null, abierta: false,
  }]))
  const todos = [...m.candidatos, ...sueltos], conocido = new Map(m.conocidos.map((k) => [k.cliente, k]))
  const cand = new Map(todos.map((c) => [c.cliente, c])), primero = primeroDe(m.cols)
  const abiertas = m.rentas.flatMap((r): ClienteRenta[] => {
    const paso = pasoDe(m.cols, r), c = r.titular_party_id ? cand.get(r.titular_party_id) : undefined, s = m.sabe.get(r.id) ?? null
    if (!paso) return []
    return [{
      cliente: r.titular_party_id, nombre: r.quien ?? 'Sin nombre', declaracion: r.id, ficha: r.registro_id ?? r.id, situacion: situacionDe(paso, primero, !!s?.confirmada_at), fuerza: c ? fuerzaDe(c, m.ejercicio, conocido.get(c.cliente)) : 'posible',
      porque: c ? porqueDe(c, m.ejercicio, conocido.get(c.cliente)) : [], libros: !!r.titular_party_id && conLibros.has(r.titular_party_id), pre: m.prerentas.get(r.id) ?? null, sabe: s, responsableId: r.responsable_id, paso, anterior: s?.ano_antes ?? null,
    }]
  })
  const ya = new Set(m.rentas.map((r) => r.titular_party_id))
  const sin = todos.filter((c) => !c.abierta && !ya.has(c.cliente)).map((c): ClienteRenta => ({
    cliente: c.cliente, nombre: c.nombre, declaracion: null, ficha: null, situacion: 'potencial', fuerza: fuerzaDe(c, m.ejercicio, conocido.get(c.cliente)), porque: porqueDe(c, m.ejercicio, conocido.get(c.cliente)), libros: conLibros.has(c.cliente), pre: null, sabe: null, responsableId: c.responsable_id, paso: null, anterior: conocido.get(c.cliente)?.anterior ?? null,
  }))
  return [...abiertas, ...sin].sort((a, b) => orden[a.fuerza] - orden[b.fuerza] || Number(!a.pre) - Number(!b.pre) || Number(!a.libros) - Number(!b.libros) || a.nombre.localeCompare(b.nombre, 'es'))
}
export interface Cuantos { confirmados: number; casiSeguros: number; posibles: number; lejanos: number; no: number }
export function cuantos(cs: readonly ClienteRenta[]): Cuantos {
  const p = (f: Fuerza) => cs.filter((c) => c.situacion === 'potencial' && c.fuerza === f).length
  return { confirmados: cs.filter((c) => c.situacion === 'confirmado').length, casiSeguros: p('casi_seguro'), posibles: p('posible'), lejanos: p('lejano'), no: cs.filter((c) => c.situacion === 'no').length }
}

// ── Lo personal ──
export interface Personal { faltan: ('nacimiento' | 'comunidad')[]; /** Lo que falta y ya está en otro sitio de Sumied. */ propone: { nacimiento: string | null; comunidad: string | null } }
export function personalDe(r: Pick<RentaMesa, 'comunidad'>, s: Sabe | null): Personal {
  const faltan: Personal['faltan'] = [...(s && !s.nacimiento ? ['nacimiento' as const] : []), ...(!r.comunidad ? ['comunidad' as const] : [])]
  return { faltan, propone: { nacimiento: faltan.includes('nacimiento') ? s?.nacimiento_ficha ?? null : null, comunidad: faltan.includes('comunidad') && s ? comunidadDe(s.codigo_postal, s.provincia) : null } }
}
/** ¿Se puede completar entera con lo que ya hay? */
export const seCompletaSola = (p: Personal) => p.faltan.length > 0 && p.faltan.every((f) => !!p.propone[f])
/** La familia con lo propuesto puesto en el declarante: nunca pisa lo que ya esté apuntado. */
export const conLoPropuesto = (ps: readonly PersonaRenta[], p: Personal['propone']): PersonaRenta[] =>
  ps.map((x) => (x.papel === 'declarante' ? { ...x, nacimiento: x.nacimiento || p.nacimiento || '', comunidad: x.comunidad || p.comunidad || '' } : x))
const FALTA = { nacimiento: 'su fecha de nacimiento', comunidad: 'en qué comunidad vive' } as const
export const fraseFaltan = (f: Personal['faltan']) => f.map((x) => FALTA[x]).join(' y ')

// ── Qué toca con una renta ──
export type Accion = 'calcular' | 'confirmar' | 'completar' | 'mover' | 'esperar' | 'revisar' | 'duda'
export interface Siguiente { accion: Accion; titulo: string; porque: string; boton: string | null; corto: string }
export interface ParaGuiar { paso: PasoEmbudo; dias: number; situacion: Situacion; libros: boolean; pre: PreGuia | null; personal: Personal; empezada: boolean; empieza: string | null; /** REN14 · Cómo va su enlace, si lo tiene. */ enlace?: ResumenEnlace; /** REN16 · Lo que se le ha enseñado para que lo apruebe. */ visto?: Visto }
/** Una sola cosa cada vez: la primera que falta. Null si no queda nada (presentada o no se hace). */
export function siguienteDe(x: ParaGuiar): Siguiente | null {
  if (x.paso.cierre) return null
  const { faltan, propone } = x.personal
  if (porRevisar(x.enlace)) {
    const n = x.enlace!.papeles
    return { accion: 'revisar', titulo: 'Revisa lo que ha mandado', porque: `Ha contestado${n === 0 ? ', sin subir documentos' : n === 1 ? ' y ha subido 1 documento' : ` y ha subido ${n} documentos`}. Nada entra en su renta hasta que lo mires.`, boton: 'Ver lo que ha mandado', corto: 'Revisar lo que ha mandado' }
  }
  const visto = x.visto && estadoVisto(x.visto)
  if (visto === 'duda') return { accion: 'duda', titulo: 'Tiene una duda', porque: 'Pregunta algo antes de aprobar su renta. Contéstale y, si cambia algo, enséñasela otra vez.', boton: 'Ver su duda', corto: 'Contestar su duda' }
  if (x.libros && (!x.pre || x.pre.vieja) && x.paso.clave !== 'aprobar' && x.paso.clave !== 'presentar') {
    return { accion: 'calcular', titulo: x.pre ? 'Vuelve a calcular su pre-renta' : 'Calcula su pre-renta', porque: x.pre ? 'Algo ha cambiado desde la última vez.' : 'Sus libros ya están en Sumied: sale un resultado aproximado sin pedirle nada.', boton: 'Calcular', corto: x.pre ? 'Volver a calcular' : 'Calcular la pre-renta' }
  }
  if (x.situacion === 'potencial') return { accion: 'confirmar', titulo: 'Confirma que se la hacéis', porque: x.pre?.resultado_cents != null ? 'Ya tienes su resultado aproximado para enseñárselo.' : 'Es un cliente potencial: aún no ha dicho que sí.', boton: 'Ha dicho que sí', corto: 'Confirmar con el cliente' }
  if (faltan.length) {
    const hay = faltan.filter((f) => propone[f])
    return {
      accion: 'completar', titulo: `Falta ${fraseFaltan(faltan)}`, corto: `Falta ${fraseFaltan(faltan)}`, boton: hay.length ? 'Revisar y guardar' : 'Apuntarlo',
      porque: !hay.length ? 'Sin eso el cálculo no es fiable.' : hay.length === faltan.length ? 'Está en su ficha de cliente: solo hay que darlo por bueno.' : `En su ficha ya está ${fraseFaltan(hay)}.`,
    }
  }
  switch (x.paso.clave) {
    case 'por_pedir': return { accion: 'mover', titulo: 'Pídele la documentación', porque: x.enlace?.caduca_at ? 'Su enlace ya está hecho: cópialo abajo y mándaselo.' : 'Crea abajo su enlace, para que conteste y suba su documentación, y mándaselo.', boton: 'Ya se la he pedido', corto: 'Pedir la documentación' }
    case 'pedidos': return { accion: 'mover', titulo: 'Espera su documentación', porque: x.dias ? `Se le pidió hace ${x.dias === 1 ? '1 día' : `${x.dias} días`}.` : 'Se le ha pedido hoy.', boton: 'Ya ha llegado', corto: 'Esperando su documentación' }
    case 'preparar': return x.empezada
      ? { accion: 'mover', titulo: 'Hazla y mándasela', porque: 'Contrástala con los datos fiscales de Hacienda. Después, enséñasela abajo, en «Su visto bueno».', boton: 'Ya se la he mandado', corto: 'Hacerla' }
      : { accion: 'esperar', titulo: 'Lista para cuando empiece la campaña', porque: `${x.empieza ? `Hacienda abre el ${x.empieza}` : 'Hacienda aún no ha abierto la campaña'}: ese día se contrasta con sus datos fiscales.`, boton: null, corto: 'Lista para la campaña' }
    case 'aprobar': if (visto === 'aprobada') return { accion: 'mover', titulo: 'Ya la ha aprobado', porque: 'Ha dado el visto bueno al resultado y al precio en su enlace.', boton: 'Pasarla a presentar', corto: 'Aprobada: pasarla a presentar' }
      return { accion: 'mover', titulo: 'Espera su visto bueno', porque: x.dias ? `La tiene desde hace ${x.dias === 1 ? '1 día' : `${x.dias} días`}.` : 'La tiene desde hoy.', boton: 'La ha aprobado', corto: 'Esperando su visto bueno' }
    case 'presentar': return x.empezada
      ? { accion: 'mover', titulo: 'Preséntala', porque: 'El cliente ya la ha aprobado.', boton: 'Dar por presentada', corto: 'Presentarla' }
      : { accion: 'esperar', titulo: 'Aprobada, a la espera de Hacienda', porque: x.empieza ? `Se puede presentar desde el ${x.empieza}.` : 'Hacienda aún no ha abierto la campaña.', boton: null, corto: 'Presentar al abrir la campaña' }
    default: return null
  }
}

export interface Guiada { s: Siguiente | null; potencial: boolean; libros: boolean }
/** Lo que toca con cada renta abierta, por el id de su tarjeta. */
export function siguientesDe(e: { enlaces?: ReadonlyMap<string, ResumenEnlace>; vistos?: ReadonlyMap<string, Visto>; clientes: readonly ClienteRenta[]; rentas: readonly RentaMesa[]; cols: readonly ColumnaEmbudo[]; empezada: boolean; empieza: string | null }): Map<string, Guiada> {
  const dias = new Map(e.cols.flatMap((c) => c.tarjetas).map((t) => [t.id, t.dias])), porId = new Map(e.rentas.map((r) => [r.id, r]))
  return new Map(e.clientes.flatMap((c) => {
    const r = c.declaracion ? porId.get(c.declaracion) : undefined
    if (!r || !c.ficha || !c.paso) return []
    const s = siguienteDe({ paso: c.paso, dias: dias.get(c.ficha) ?? 0, situacion: c.situacion, libros: c.libros, pre: c.pre, personal: personalDe(r, c.sabe), empezada: e.empezada, empieza: e.empieza, enlace: e.enlaces?.get(r.id), visto: e.vistos?.get(r.id) })
    return [[c.ficha, { s, potencial: c.situacion === 'potencial', libros: c.libros }] as const]
  }))
}

// ── El plan de la campaña ──
export type ClavePlan = 'quien' | 'calcular' | 'personal' | 'documentacion' | 'hacienda' | 'presentar'
export interface PasoPlan { clave: ClavePlan; titulo: string; hechas: number; total: number; estado: 'hecho' | 'ahora' | 'luego' | 'espera'; explica: string; boton: string | null }
export interface EntradaPlan { clientes: readonly ClienteRenta[]; rentas: readonly RentaMesa[]; cols: readonly ColumnaEmbudo[]; autonomos: readonly CandidatoPrerenta[]; empezada: boolean; empieza: string | null }
const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`

const SIN_NADIE = 'Empieza al confirmar al primer cliente.'
export function planDe(e: EntradaPlan): { pasos: PasoPlan[]; completables: string[] } {
  const c = cuantos(e.clientes), primero = primeroDe(e.cols)
  const porId = new Map(e.rentas.map((r) => [r.id, r]))
  const conf = e.clientes.filter((x) => x.situacion === 'confirmado' && x.declaracion)
  const vivas = conf.filter((x) => { const p = pasoDe(e.cols, porId.get(x.declaracion!)!); return p && !p.cierre })
  const presentadas = conf.length - vivas.length
  // Las que se pueden calcular: los autónomos activos con libros a los que no se les ha dicho que no.
  const no = new Set(e.clientes.filter((x) => x.situacion === 'no').map((x) => x.cliente)), delCliente = new Map(e.clientes.map((x) => [x.cliente, x]))
  const calc = e.autonomos.filter((a) => a.activo && !a.noSePuede && !no.has(a.cliente)), calculadas = calc.filter((a) => { const p = delCliente.get(a.cliente)?.pre; return p && !p.vieja }).length
  const sinPersonal = vivas.map((x) => ({ x, p: personalDe(porId.get(x.declaracion!)!, x.sabe) })).filter((y) => y.p.faltan.length)
  const completables = sinPersonal.filter((y) => seCompletaSola(y.p)).map((y) => y.x.declaracion!)
  const porPedir = vivas.filter((x) => pasoDe(e.cols, porId.get(x.declaracion!)!)?.id === primero?.id).length
  const apoderados = vivas.filter((x) => x.sabe?.apoderado).length
  const decidir = c.casiSeguros + c.posibles

  const lista: (Omit<PasoPlan, 'estado'> & { espera?: boolean })[] = [
    { clave: 'quien', titulo: 'Saber a quién se la hacéis', hechas: c.confirmados + c.no, total: c.confirmados + c.no + decidir, boton: 'Ver los clientes',
      explica: decidir ? `${n(c.casiSeguros, 'casi seguro', 'casi seguros')} y ${n(c.posibles, 'posible', 'posibles')} por confirmar.` : 'Todos los clientes tienen respuesta.' },
    { clave: 'calcular', titulo: 'Calcular con lo que ya hay en Sumied', hechas: calculadas, total: calc.length, boton: 'Preparar pre-rentas',
      explica: !calc.length ? 'Ningún autónomo activo con libros en Sumied.' : calculadas === calc.length ? 'Todas las que salen de los libros están calculadas.' : `De sus libros y retenciones sale un resultado aproximado: ${n(calc.length - calculadas, 'autónomo', 'autónomos')} sin calcular.` },
    { clave: 'personal', titulo: 'Completar los datos personales', hechas: vivas.length - sinPersonal.length, total: vivas.length, boton: completables.length ? `Completar ${completables.length.toLocaleString('es-ES')}` : 'Ver las rentas',
      explica: !vivas.length ? SIN_NADIE : !sinPersonal.length ? 'Fecha de nacimiento y comunidad, apuntadas en todas las confirmadas.' : `${n(sinPersonal.length, 'confirmada sin', 'confirmadas sin')} nacimiento o comunidad.${completables.length ? ` En ${completables.length.toLocaleString('es-ES')} ya ${completables.length === 1 ? 'está' : 'están'} en su ficha.` : ''}` },
    { clave: 'documentacion', titulo: 'Pedir la documentación', hechas: vivas.length - porPedir, total: vivas.length, boton: 'Ver a quién',
      explica: !vivas.length ? SIN_NADIE : porPedir ? `${n(porPedir, 'confirmada', 'confirmadas')} sin pedir nada todavía.` : 'Pedida a todos los confirmados.' },
    { clave: 'hacienda', titulo: 'Contrastar con los datos de Hacienda', hechas: apoderados, total: vivas.length, boton: 'Ver los apoderamientos', espera: true,
      explica: `Sumied todavía no trae solo los datos fiscales.${e.empezada ? '' : e.empieza ? ` Hacienda abre la campaña el ${e.empieza}.` : ''}${vivas.length ? ` Tenéis apoderamiento de ${apoderados.toLocaleString('es-ES')} de ${n(vivas.length, 'confirmado', 'confirmados')}.` : ''}` },
    { clave: 'presentar', titulo: 'Hacer, aprobar y presentar', hechas: presentadas, total: conf.length, boton: 'Ir a las declaraciones', espera: !e.empezada,
      explica: e.empezada ? `${n(vivas.length, 'por presentar', 'por presentar')}.` : e.empieza ? `Se presenta desde el ${e.empieza}.` : 'Hacienda aún no ha abierto la campaña.' },
  ]
  let puesto = false
  const pasos = lista.map(({ espera, ...p }): PasoPlan => {
    if (espera) return { ...p, estado: 'espera' }
    if (p.total > 0 && p.hechas >= p.total) return { ...p, estado: 'hecho' }
    if (!puesto && p.total > 0) { puesto = true; return { ...p, estado: 'ahora' } }
    return { ...p, estado: 'luego' }
  })
  return { pasos, completables }
}

// ── Lo que sabe Sumied, para leerlo ──
const PAPEL = { socio: 'Socio', administrador: 'Administrador', admin_socio: 'Socio y administrador' } as const
export interface DatoSabido { que: string; valor: string; de: string }
const dia = (iso: string) => iso.split('-').reverse().join('/')
export function loQueSabe(r: Pick<RentaMesa, 'comunidad'>, s: Sabe, ejercicio: number, importe: (cents: number) => string): DatoSabido[] {
  const p = personalDe(r, s)
  return [
    s.nacimiento ? { que: 'Nacimiento', valor: dia(s.nacimiento), de: 'apuntado en la renta' } : p.propone.nacimiento ? { que: 'Nacimiento', valor: dia(p.propone.nacimiento), de: 'de su ficha, sin confirmar' } : null,
    r.comunidad ? { que: 'Vive en', valor: nombreComunidad(r.comunidad) ?? r.comunidad, de: 'apuntado en la renta' } : p.propone.comunidad ? { que: 'Vive en', valor: nombreComunidad(p.propone.comunidad)!, de: 'por su domicilio fiscal, sin confirmar' } : null,
    ...s.conyuges.map((x) => ({ que: 'Cónyuge', valor: x, de: 'de su ficha' })),
    ...s.sociedades.map((x) => ({ que: PAPEL[x.papel], valor: `${x.nombre}${x.porcentaje ? ` (${Number(x.porcentaje).toLocaleString('es-ES')} %)` : ''}`, de: 'puede tener sueldo o dividendos' })),
    s.ano_antes ? { que: `Renta de ${ejercicio - 1}`, valor: `${s.ano_antes.modalidad === 'conjunta' ? 'Conjunta' : 'Individual'}${s.ano_antes.resultado_cents == null ? '' : `, ${importe(s.ano_antes.resultado_cents)}`}`, de: 'hecha aquí' } : null,
    s.ano_antes?.casas ? { que: 'Casas', valor: s.ano_antes.casas === 1 ? '1 declarada' : `${s.ano_antes.casas} declaradas`, de: `de su renta de ${ejercicio - 1}` } : null,
  ].filter((x): x is DatoSabido => !!x)
}
/** Lo que hay que pedirle, según lo que ya se sabe de él. */
export function quePedirle(s: Sabe | null, libros: boolean, conHijos: boolean): string[] {
  return [
    s?.ano_antes ? null : 'La renta del año anterior',
    libros ? null : 'Certificado de retenciones de su empresa o pensión',
    ...(s?.sociedades ?? []).map((x) => `Lo cobrado de ${x.nombre}: sueldo y dividendos`),
    'Alquileres, casas compradas o vendidas y recibo del IBI', 'Bancos, fondos y acciones', 'Planes de pensiones y donativos', conHijos ? 'Guardería y gastos de los hijos' : 'Si ha cambiado algo en la familia: boda, hijos, mayores a cargo',
  ].filter((x): x is string => !!x)
}
