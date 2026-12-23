// Una base de mentira, en memoria, con lo justo para la pantalla de Tareas. Todo inventado (T11).
type Fila = Record<string, unknown>
const dia = (n: number, h = 18) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.toISOString() }
const PERSONAS = [['u1', 'Eva Inventada'], ['u2', 'Ana Ejemplo'], ['u3', 'Luis Ficticio'], ['u4', 'Marta Supuesta']].map(([user_id, nombre]) => ({ user_id, nombre, correo: `${user_id}@ejemplo.invalid` }))
const FICHAS: Record<string, string> = { r1: 'Bar de Mentira SL', r2: 'Talleres Supuestos SL', r3: 'Clínica Ficticia SLP', r4: 'Academia Imaginaria SL', r5: 'Reformas de Ejemplo SL', r6: 'Muebles de Mentira SL' }
const T = (id: string, titulo: string, registro_id: string | null, responsable_id: string | null, vence_at: string | null, x: Fila = {}): Fila => ({
  id, account_id: 'c', titulo, detalle: null, estado: 'pendiente', prioridad: 0, vence_at, empieza_at: null, responsable_id, creada_por: 'u2', registro_id, conversacion_id: null, padre_id: null,
  etiquetas: [], pide_aprobacion: false, repetir: null, orden: null, creado_at: dia(-9), hecha_at: null, archivado_at: null, esperando_motivo: null, esperando_hasta: null, estimado_min: null,
  subtareas_total: 0, subtareas_hechas: 0, bloqueada: false, archivos: 0, sin_leer: 0, minutos: 0, ...x })
const tablas: Record<string, Fila[]> = {
  conta_crm_tarea: [
    T('t1', 'Presentar el 303 rectificativo', 'r1', 'u1', dia(-2), { estado: 'en_curso', sin_leer: 1, prioridad: 3 }),
    T('t2', 'Llamar por la nómina de diciembre', 'r2', 'u1', dia(-1), { creada_por: 'u3' }),
    T('t3', 'Enviar el borrador de cuentas', 'r3', 'u1', dia(0, 23), { estado: 'en_curso', sin_leer: 2, archivos: 1, detalle: 'Falta cuadrar el inmovilizado antes de generar el borrador.' }),
    T('t4', 'Contestar el requerimiento del IVA', 'r4', 'u1', dia(0, 23), { creada_por: 'u1', prioridad: 4 }),
    T('t5', 'Pedir el DNI de los dos socios', 'r5', 'u1', dia(1), { estado: 'esperando', esperando_motivo: 'lo manda el cliente' }),
    T('t6', 'Revisar el contrato de alquiler', 'r6', 'u1', dia(2), { etiquetas: ['laboral'] }),
    T('t7', 'Preparar el resumen anual', 'r3', 'u1', dia(6)),
    T('t8', 'Actualizar los datos del banco', 'r5', 'u1', null),
    T('t9', 'Dar de alta a dos trabajadores', 'r1', 'u3', dia(0, 23), { creada_por: 'u1', estado: 'en_curso' }),
    T('t10', 'Reclamar las facturas de noviembre', 'r2', 'u2', dia(-3), { creada_por: 'u1', estado: 'esperando' }),
    T('t11', 'Clasificar el correo que ha entrado', 'r2', null, dia(0, 23)),
    T('t12', 'Contestar una duda sobre dietas', 'r6', null, null),
  ],
  conta_crm_tarea_punto: [['p1', 't3', 'Cuadrar el inmovilizado', dia(-1)], ['p2', 't3', 'Generar el borrador', null], ['p3', 't3', 'Enviarlo al cliente', null]].map(([id, tarea_id, texto, hecho_at], i) => (
    { id, tarea_id, texto, hecho_at, lista: 'Pasos', orden: i, responsable_id: null, vence_at: null, donde_texto: null, donde_ruta: null, rojo_si: null, quien_texto: null, a_clientes: false })),
  conta_crm_registro: Object.entries(FICHAS).map(([id, titulo]) => ({ id, titulo, correo: null, account_id: 'c' })),
  conta_crm_tarea_plantilla: [{ id: 'pl1', nombre: 'Alta de autónomo', sector: 'asesoria', account_id: 'c' }],
}
/** ?falla=<id>: esa tarea no se deja cambiar. */
const falla = new URLSearchParams(location.search).get('falla')
/** ?lenta=1: la primera lectura de la lista tarda, y trae lo que había al pedirla. */
let lentas = new URLSearchParams(location.search).has('lenta') ? 1 : 0
const comentario = (id: string, autor_id: string, autor: string, texto: string) => ({ id, tipo: 'mensaje', autor_id, autor, texto, menciones: [], menciona_equipos: [], respuesta_a: null, reacciones: {}, datos: {}, editado_at: null, borrado_at: null, creado_at: dia(-1), archivos: [], objeto: 'tarea', objeto_id: 't3', leido_hasta: null })
const cerrada = (t: Fila) => t.estado === 'hecha' || t.estado === 'cancelada'
const fila = (t: Fila) => {
  const p = tablas.conta_crm_tarea_punto.filter((x) => x.tarea_id === t.id)
  return { ...t, registro_titulo: FICHAS[t.registro_id as string] ?? null, mi_papel: t.responsable_id === 'u1' ? 'responsable' : null, puntos_total: p.length, puntos_hechos: p.filter((x) => x.hecho_at).length }
}
const RPC: Record<string, (a: Record<string, unknown>) => unknown> = {
  conta_crm_canal_personas: () => PERSONAS,
  conta_crm_tareas: ({ p_vista: v, p_filtro: f }) => tablas.conta_crm_tarea.filter((t) => (v === 'hago' ? t.responsable_id === 'u1' : v === 'encargue' ? t.creada_por === 'u1' && t.responsable_id !== 'u1'
    : v === 'sin_asignar' ? !t.responsable_id : v === 'subtareas' || v === 'observo' || v === 'ayudo' ? false : true) && ((f as Fila)?.hechas || !cerrada(t)))
    .sort((a, b) => String(a.vence_at ?? '9').localeCompare(String(b.vence_at ?? '9'))).map(fila),
  conta_crm_tarea_crear: ({ p_datos: d }) => { const x = d as Fila; const id = `n${tablas.conta_crm_tarea.length}`; tablas.conta_crm_tarea.push(T(id, x.titulo as string, (x.registro_id as string) ?? null, (x.responsable_id as string) ?? null, (x.vence_at as string) ?? null, { creada_por: 'u1' })); return id },
  conta_crm_comentarios: ({ p_id }) => (p_id === 't3' ? [comentario('m1', 'u4', 'Marta Supuesta', 'El inmovilizado ya cuadra. Falta que generes el borrador.')] : []),
}
function consulta(nombre: string) {
  const filtros: ((f: Fila) => boolean)[] = []
  let cambios: Fila | null = null, nueva: Fila | null = null, una = false
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown) => {
      const t = (tablas[nombre] ??= [])
      if (nueva) t.push({ id: `x${t.length}`, hecho_at: null, lista: 'Pasos', ...nueva })
      const r = t.filter((f) => filtros.every((x) => x(f)))
      if (cambios && r.some((f) => f.id === falla)) return Promise.resolve({ data: null, error: { message: 'no tienes permiso para cambiarla.' } }).then(ok)
      if (cambios) for (const f of r) Object.assign(f, cambios)
      return Promise.resolve({ data: una ? r[0] ?? null : r.map((f) => ({ ...f })), error: null }).then(ok)
    },
    update: (c: Fila) => { cambios = c; return q }, insert: (c: Fila) => { nueva = c; return q },
    eq: (k: string, v: unknown) => { filtros.push((f) => f[k] === undefined || f[k] === v); return q },
    ilike: (k: string, v: string) => { filtros.push((f) => String(f[k] ?? '').toLowerCase().includes(v.replaceAll('%', '').toLowerCase())); return q },
    maybeSingle: () => { una = true; return q }, single: () => { una = true; return q },
  }
  for (const m of ['select', 'order', 'limit', 'is', 'in', 'or', 'not', 'gte', 'lte', 'neq', 'delete', 'upsert']) q[m] = () => q
  return q
}
export const isSupabaseEnabled = true
export const supabase = {
  from: consulta,
  rpc: (n: string, a: Record<string, unknown>) => {
    const r = { data: RPC[n] ? RPC[n](a) : null, error: null }
    if (n !== 'conta_crm_tareas' || a.p_vista !== 'hago' || !lentas) return Promise.resolve(r)
    lentas = 0
    return new Promise((ok) => { setTimeout(() => ok(r), 4000) })
  },
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
  channel: () => { const c = { on: () => c, subscribe: () => c, unsubscribe: () => undefined }; return c }, removeChannel: () => undefined,
}
