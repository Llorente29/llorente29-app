// Una base de mentira, en memoria, con lo justo para la pantalla de Embudos. Todo inventado (T11).
import { PASOS } from '@/modules/conta/crm/constituciones/modelo'
type Fila = Record<string, unknown>
const dia = (n: number, h?: number) => { const d = new Date(); d.setDate(d.getDate() + n); if (h != null) d.setHours(h, 0, 0, 0); return d.toISOString() }
const PERSONAS = [['u1', 'Eva Inventada'], ['u2', 'Ana Ejemplo'], ['u3', 'Luis Ficticio'], ['u4', 'Marta Supuesta']].map(([user_id, nombre]) => ({ user_id, nombre, correo: `${user_id}@ejemplo.invalid` }))
/** ?lento=1: el ajuste de Cobros tarda. ?vacia=1: sin tablero de constituciones ni notas. ?falla=<id>: esa tarjeta no se deja cambiar. */
const p = new URLSearchParams(location.search)
const vacia = p.has('vacia'), falla = p.get('falla')
const c = (id: string, nombre: string, paso: string, dias: number, responsable_id: string | null, marcados: number, x: Fila = {}): Fila => ({
  id, account_id: 'c', embudo_id: 'circe', titulo: `Constitución de ${nombre}`, paso_id: `c-${paso}`, paso_desde: dia(-dias), creado_at: dia(-dias - 12), actualizado_at: dia(0), responsable_id, party_id: null,
  telefono: null, correo: null, archivado_at: null, importe: null, externo_crm: null,
  datos: { estatutos: 'tipo', capital: 3000, contacto: 'Persona Inventada', hechos: PASOS.find((s) => s.clave === paso)!.puntos.slice(0, marcados).map((q) => q.clave) }, ...x })
let nNota = 0
const n = (id: string, cliente: string, paso: string, dias: number, importe: number, mes = '2026-12', motivo: string | null = null): Fila => {
  const numero = `NC-2026-${String(100 + ++nNota)}`
  return { id, account_id: 'c', embudo_id: 'cob', titulo: `${numero} · ${cliente}`, paso_id: `k-${paso}`, paso_desde: dia(-dias), creado_at: dia(-dias), actualizado_at: dia(0), responsable_id: 'u4', party_id: `p-${id}`,
    archivado_at: null, importe, externo_crm: 'sumied_cobros', datos: { recibo_id: id, company_id: 'e1', numero, mes, cargo_el: `${mes}-28`, motivo } }
}
const tarea = (id: string, titulo: string, registro_id: string, vence_at: string | null, x: Fila = {}): Fila => ({ id, account_id: 'c', titulo, registro_id, vence_at, estado: 'pendiente', responsable_id: 'u1', creada_por: 'u1', padre_id: null, repetir: null, etiquetas: [], ...x })
const PASOS_COBRO: [string, string, number, number | null, string | null][] = [['por_cargar', 'Por cargar', 10, null, null], ['cargado', 'Cargado', 20, 10, null], ['cobrado', 'Cobrado', 30, null, 'ganado'], ['devuelto', 'Devuelto', 40, 3, null],
  ['vuelto_a_pasar', 'Vuelto a pasar', 50, 10, null], ['aviso_1', 'Aviso 1', 60, 7, null], ['aviso_2_3', 'Aviso 2 · 3', 70, 7, null], ['suspendido', 'Suspendido', 80, null, null], ['cerrado', 'Cerrado', 90, null, 'ganado'], ['anulado', 'Anulada', 100, null, 'perdido']]
const tablas: Record<string, Fila[]> = {
  conta_crm_objeto: vacia ? [] : [{ id: 'o1', account_id: 'c', clave: 'tramite' }, { id: 'o2', account_id: 'c', clave: 'cobro' }],
  conta_crm_embudo: [{ id: 'circe', account_id: 'c', objeto_id: 'o1', clave: 'constitucion_circe', archivado_at: null }, { id: 'cob', account_id: 'c', objeto_id: 'o2', clave: 'cobros', archivado_at: null }],
  conta_crm_paso: [
    ...PASOS.map((s, i) => ({ id: `c-${s.clave}`, account_id: 'c', embudo_id: 'circe', clave: s.clave, nombre: s.nombre, orden: (i + 1) * 10, color: s.color, dias_max: s.dias_max ?? null, cierre: s.cierre ?? null, archivado_at: null })),
    ...PASOS_COBRO.map(([clave, nombre, orden, dias_max, cierre]) => ({ id: `k-${clave}`, account_id: 'c', embudo_id: 'cob', clave, nombre, orden, color: null, dias_max, cierre, archivado_at: null })),
  ],
  conta_crm_registro: [
    c('r1', 'Reformas de Ejemplo SL', 'datos', 8, 'u3', 4), c('r2', 'Panadería Inventada SL', 'datos', 2, 'u2', 6), c('r3', 'Clínica Ficticia SLP', 'nombre', 1, 'u2', 1), c('r4', 'Muebles de Mentira SL', 'due', 1, 'u1', 2),
    c('r5', 'Transportes Supuestos SL', 'firma', 3, 'u3', 1), c('r6', 'Academia Imaginaria SL', 'registro', 14, 'u3', 1), c('r7', 'Estudio Hipotético SL', 'altas', 2, null, 0),
    c('r8', 'Talleres Supuestos SL', 'terminada', 5, 'u2', 0), c('r9', 'Bar de Mentira SL', 'terminada', 20, 'u1', 0),
    n('n1', 'Cafetería de Prueba SL', 'por_cargar', 1, 180), n('n2', 'Imprenta Imaginaria SL', 'por_cargar', 1, 95.5), n('n3', 'Clínica Ficticia SLP', 'cargado', 4, 320), n('n4', 'Muebles de Mentira SL', 'cargado', 4, 145),
    n('n5', 'Talleres Supuestos SL', 'devuelto', 5, 210, '2026-12', 'Sin fondos'), n('n6', 'Transportes Supuestos SL', 'aviso_1', 3, 390, '2026-11', 'Cuenta cancelada'),
    n('n7', 'Estudio Hipotético SL', 'cobrado', 3, 150), n('n8', 'Óptica Inventada SL', 'cobrado', 3, 88), n('n9', 'Gimnasio Ficticio SL', 'cobrado', 30, 240, '2026-11'), n('n10', 'Librería Hipotética SL', 'cerrado', 12, 60, '2026-11'),
  ].filter(() => !vacia),
  conta_crm_actividad: [{ id: 'a1', registro_id: 'r1', tipo: 'nota', datos: { texto: 'El cliente prefiere firmar por la mañana.' }, autor_id: 'u2', at: dia(-6) }],
  conta_crm_tarea: [tarea('t1', 'Pedir el DNI de los dos socios', 'r1', dia(1, 18)), tarea('t2', 'Confirmar el domicilio social', 'r1', dia(-1, 18), { responsable_id: 'u3' }), tarea('t4', 'Enviar los estatutos a la notaría', 'r2', dia(0, 23)), tarea('t5', 'Pedir el DUE firmado', 'r4', dia(6, 18)), tarea('t6', 'Llamar al Registro', 'r6', dia(-3, 18), { responsable_id: 'u3' }),
    tarea('t3', 'Llamar por el cargo devuelto', 'n5', dia(1, 18), { responsable_id: 'u4', etiquetas: ['cobro_devuelto'] })],
}
const mensaje = (id: string, autor_id: string, autor: string, texto: string) => ({ id, tipo: 'mensaje', autor_id, autor, texto, menciones: [], menciona_equipos: [], respuesta_a: null, reacciones: {}, datos: {}, editado_at: null, borrado_at: null, creado_at: dia(-1), archivos: [], objeto: 'registro', objeto_id: 'r1', leido_hasta: null })
const tocar = (id: unknown, cambios: Fila) => { const f = tablas.conta_crm_registro.find((r) => r.id === id)!; Object.assign(f, cambios, { actualizado_at: new Date().toISOString() }) }
const RPC: Record<string, (a: Fila) => unknown> = {
  conta_crm_canal_personas: () => PERSONAS,
  conta_crm_mover: ({ p_registro, p_paso }) => { if (p_registro === falla) throw new Error('CRM: no puedes mover esa ficha.'); tocar(p_registro, { paso_id: p_paso, paso_desde: new Date().toISOString() }); return null },
  conta_crm_archivar: ({ p_registro }) => { tocar(p_registro, { archivado_at: new Date().toISOString() }); return null },
  conta_crm_crear_registro: ({ p_ficha }) => { const f = p_ficha as Fila; const id = `z${tablas.conta_crm_registro.length}`; tablas.conta_crm_registro.push({ ...c(id, 'x', 'datos', 0, null, 0), ...f }); return id },
  conta_crm_tareas: ({ p_filtro }) => tablas.conta_crm_tarea.filter((t) => t.registro_id === (p_filtro as Fila).registro_id && t.estado !== 'hecha'),
  conta_crm_tarea_crear: ({ p_datos }) => { const x = p_datos as Fila; const id = `t${tablas.conta_crm_tarea.length + 1}`; tablas.conta_crm_tarea.push(tarea(id, x.titulo as string, x.registro_id as string, x.vence_at as string)); return id },
  conta_crm_comentarios: ({ p_id }) => (p_id === 'r1' ? [mensaje('m1', 'u3', 'Luis Ficticio', 'Falta el DNI de los dos socios. Se lo he vuelto a pedir.')] : []),
  conta_crm_cobro_ajuste_leer: ({ p_company }) => ({ encendido: p_company === 'e1' && !vacia, tarea_para: 'u4', tarea_para_nombre: 'Marta Supuesta', tarea_dias: 2, cambiado_at: null, cambiado_nombre: null, puede_cambiar: true }),
  conta_crm_cobranza_ajuste_leer: () => ({ encendida: true, dias_vence: 7, cambiado_at: null, puede_cambiar: true }),
}
const valor = (f: Fila, k: string) => (k.startsWith('datos->>') ? (f.datos as Fila | undefined)?.[k.slice(8)] : f[k])
function consulta(nombre: string) {
  const filtros: ((f: Fila) => boolean)[] = []
  let cambios: Fila | null = null, una = false, tramo: [number, number] | null = null
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown) => {
      let r = (tablas[nombre] ??= []).filter((f) => filtros.every((x) => x(f)))
      if (cambios && r.some((f) => f.id === falla)) r = []
      if (cambios) for (const f of r) Object.assign(f, cambios, { actualizado_at: new Date(Date.now() + 1).toISOString() })
      if (tramo) r = r.slice(tramo[0], tramo[1] + 1)
      return Promise.resolve({ data: una ? r[0] ?? null : structuredClone(r), error: null }).then(ok)
    },
    update: (x: Fila) => { cambios = x; return q },
    eq: (k: string, v: unknown) => { filtros.push((f) => valor(f, k) === v); return q },
    in: (k: string, v: unknown[]) => { filtros.push((f) => v.includes(valor(f, k))); return q },
    is: (k: string, v: unknown) => { filtros.push((f) => (valor(f, k) ?? null) === v); return q },
    range: (a: number, b: number) => { tramo = [a, b]; return q },
    maybeSingle: () => { una = true; return q }, single: () => { una = true; return q },
  }
  for (const m of ['select', 'order', 'limit', 'or', 'not', 'gte', 'lte', 'neq', 'contains', 'upsert', 'insert', 'ilike']) q[m] = () => q
  return q
}
export const isSupabaseEnabled = true
export const supabase = {
  from: consulta,
  rpc: async (nombre: string, a: Fila) => { if (p.has('lento') && nombre === 'conta_crm_cobro_ajuste_leer') await new Promise((r) => setTimeout(r, 3000)); try { return { data: RPC[nombre] ? RPC[nombre](a) : null, error: null } } catch (e) { return { data: null, error: { message: (e as Error).message } } } },
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
  channel: () => { const x = { on: () => x, subscribe: () => x, unsubscribe: () => undefined }; return x }, removeChannel: () => undefined,
}
