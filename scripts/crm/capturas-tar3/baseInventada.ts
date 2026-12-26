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
    T('t3', 'Enviar el borrador de cuentas', 'r3', 'u1', dia(0, 23), { estado: 'en_curso', sin_leer: 2, archivos: 2, estimado_min: 120, minutos: 42, empieza_at: dia(-1, 9), etiquetas: ['cuentas anuales'], detalle: 'Falta cuadrar el inmovilizado antes de generar el borrador.' }),
    T('t4', 'Contestar el requerimiento del IVA', 'r4', 'u1', dia(0, 23), { creada_por: 'u1', prioridad: 4 }),
    T('t5', 'Pedir el DNI de los dos socios', 'r5', 'u1', dia(1), { estado: 'esperando', esperando_motivo: 'lo manda el cliente' }),
    T('t6', 'Revisar el contrato de alquiler', 'r6', 'u1', dia(5), { etiquetas: ['laboral'], empieza_at: dia(1, 9), estimado_min: 300 }),
    T('t7', 'Preparar el resumen anual', 'r3', 'u1', dia(8), { empieza_at: dia(5, 9), estimado_min: 480 }),
    T('t8', 'Actualizar los datos del banco', 'r5', 'u1', null),
    T('t9', 'Dar de alta a dos trabajadores', 'r1', 'u3', dia(0, 23), { creada_por: 'u1', estado: 'en_curso', estimado_min: 90 }),
    T('t10', 'Reclamar las facturas de noviembre', 'r2', 'u2', dia(-3), { creada_por: 'u1', estado: 'revision', pide_aprobacion: true }),
    T('t11', 'Clasificar el correo que ha entrado', 'r2', null, dia(0, 23)),
    T('t12', 'Contestar una duda sobre dietas', 'r6', null, null),
    // GAN1 · ?gantt: una subtarea, para verla debajo de la suya. ?muchas: 1.200 tareas más.
    ...(new URLSearchParams(location.search).has('gantt') ? [T('t13', 'Recoger los certificados del banco', 'r3', 'u1', dia(7), { empieza_at: dia(6, 9), padre_id: 't7' })] : []),
    ...(new URLSearchParams(location.search).has('muchas') ? Array.from({ length: 1200 }, (_, i) => T(`m${i}`, `Tarea inventada número ${i}`, 'r1', 'u1', dia(i % 90), { empieza_at: dia((i % 90) - 4, 9) })) : []),
  ],
  // GAN1 · t7 espera a t6 y t6 a t5: t7 empieza el mismo día en que acaba t6.
  conta_crm_tarea_dependencia: new URLSearchParams(location.search).has('gantt') ? [{ account_id: 'c', tarea_id: 't6', depende_de: 't5' }, { account_id: 'c', tarea_id: 't7', depende_de: 't6' }] : [],
  conta_crm_tarea_punto: [['p1', 't3', 'Cuadrar el inmovilizado', dia(-1)], ['p2', 't3', 'Generar el borrador', null], ['p3', 't3', 'Enviarlo al cliente', null]].map(([id, tarea_id, texto, hecho_at], i) => (
    { id, tarea_id, texto, hecho_at, lista: 'Pasos', orden: i, responsable_id: null, vence_at: null, donde_texto: null, donde_ruta: null, rojo_si: null, quien_texto: null, a_clientes: false })),
  conta_crm_archivo: [['a1', 'Balance de noviembre.xlsx', 48_200], ['a2', 'Borrador de cuentas.pdf', 312_000]].map(([id, nombre, bytes]) => ({ id, nombre, bytes, objeto: 'tarea', objeto_id: 't3', ruta: `c/${id}`, subido_por: 'u4', creado_at: dia(-1), borrado_at: null })),
  conta_crm_tarea_tiempo: [{ id: 'h1', tarea_id: 't3', user_id: 'u1', inicio_at: dia(-1, 9), fin_at: dia(-1, 10), minutos: 42 }],
  conta_crm_tarea_persona: [{ tarea_id: 't3', user_id: 'u4', papel: 'colaborador' }, { tarea_id: 't3', user_id: 'u3', papel: 'observador' }],
  conta_crm_registro: Object.entries(FICHAS).map(([id, titulo]) => ({ id, titulo, correo: null, account_id: 'c' })),
  conta_crm_tarea_plantilla: [{ id: 'pl1', nombre: 'Alta de autónomo', sector: 'asesoria', account_id: 'c' }],
}
/** ?falla=<id>: esa tarea no se deja cambiar. */
const falla = new URLSearchParams(location.search).get('falla')
/** ?lenta=1: la primera lectura de la lista tarda, y trae lo que había al pedirla. */
let lentas = new URLSearchParams(location.search).has('lenta') ? 1 : 0
const comentario = (id: string, autor_id: string, autor: string, texto: string) => ({ id, tipo: 'mensaje', autor_id, autor, texto, menciones: [], menciona_equipos: [], respuesta_a: null, reacciones: {}, datos: {}, editado_at: null, borrado_at: null, creado_at: dia(-1), archivos: [], objeto: 'tarea', objeto_id: 't3', leido_hasta: null })
/** Lo que se escribe en la conversación mientras se prueba (el más nuevo, primero). */
const dichos: Fila[] = []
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
  conta_crm_comentarios: ({ p_id }) => (p_id === 't3' ? [...dichos, ...(new URLSearchParams(location.search).has('ia') ? [comentario('m9', 'u3', 'Luis Ficticio', 'El cliente manda esta tarde el recibo del seguro.'), comentario('m8', 'u1', 'Eva Inventada', 'Perfecto, lo espero.')] : []), comentario('m1', 'u4', 'Marta Supuesta', 'El inmovilizado ya cuadra. Falta que generes el borrador.'), comentario('m0', 'u1', 'Eva Inventada', '¿Has podido mirar la furgoneta? En la contabilidad sale amortizada del todo.'),
    { ...comentario('s1', 'u2', 'Ana Ejemplo', 'Ana Ejemplo ha encargado la tarea a Eva Inventada'), tipo: 'sistema' }] : []),
  conta_crm_horarios: () => ({ puede_cambiar: false, yo: 'u1', zona: 'Europe/Madrid', hoy: dia(0).slice(0, 10), propios: {}, fuera: [],
    despacho: [1, 2, 3, 4, 5].flatMap((d) => [{ dia: d, desde: '09:00', hasta: '14:00' }, { dia: d, desde: '15:00', hasta: '18:00' }]),
    ausencias: [{ id: 'au1', user_id: 'u3', tipo: 'vacaciones', desde: dia(6).slice(0, 10), hasta: dia(9).slice(0, 10), suplente: null, nota: null, creado_por: 'u1' }] }),
}
function consulta(nombre: string) {
  const filtros: ((f: Fila) => boolean)[] = []
  let cambios: Fila | null = null, nueva: Fila | null = null, una = false, borrar = false
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown) => {
      const t = (tablas[nombre] ??= [])
      if (nueva && nombre === 'conta_crm_comentario') dichos.unshift({ ...comentario(`d${dichos.length}`, 'u1', 'Eva Inventada', nueva.texto as string), creado_at: new Date().toISOString(), datos: nueva.datos })
      if (nueva) t.push({ id: `x${t.length}`, hecho_at: null, lista: 'Pasos', ...nueva })
      const r = t.filter((f) => filtros.every((x) => x(f)))
      if (cambios && r.some((f) => f.id === falla)) return Promise.resolve({ data: null, error: { message: 'no tienes permiso para cambiarla.' } }).then(ok)
      if (cambios) for (const f of r) Object.assign(f, cambios)
      if (borrar) tablas[nombre] = t.filter((f) => !r.includes(f))
      return Promise.resolve({ data: una ? r[0] ?? null : r.map((f) => ({ ...f })), error: null }).then(ok)
    },
    update: (c: Fila) => { cambios = c; return q }, insert: (c: Fila) => { nueva = c; return q },
    delete: () => { borrar = true; return q },
    eq: (k: string, v: unknown) => { filtros.push((f) => f[k] === undefined || f[k] === v); return q },
    is: (k: string, v: unknown) => { if (v === null) filtros.push((f) => f[k] == null); return q },
    ilike: (k: string, v: string) => { filtros.push((f) => String(f[k] ?? '').toLowerCase().includes(v.replaceAll('%', '').toLowerCase())); return q },
    or: (c: string) => { const m = /^titulo\.ilike\.%(.+?)%,/.exec(c); if (m) filtros.push((f) => String(f.titulo ?? '').toLowerCase().includes(m[1].toLowerCase())); return q },
    maybeSingle: () => { una = true; return q }, single: () => { una = true; return q },
  }
  for (const m of ['select', 'order', 'limit', 'in', 'not', 'gte', 'lte', 'neq', 'upsert', 'range']) q[m] = () => q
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
  // CRMI1 · La IA de mentira: contesta siempre lo mismo.
  functions: { invoke: async (_n: string, { body }: { body: Record<string, unknown> }) => {
    await new Promise((ok) => { setTimeout(ok, 300) })
    if (String(body.texto ?? '').includes('falla')) return { data: { ok: false, texto: 'La IA está saturada ahora mismo. Vuelve a probar en un minuto.' }, error: null }
    const f = (texto: string, ...mensajes: number[]) => ({ texto, mensajes })
    const propuesta = body.que === 'pasos' ? { pasos: ['Pedir el libro mayor cerrado', 'Comprobar las amortizaciones', 'Revisar el borrador con el cliente'], estimado_min: 90 }
      : body.que === 'resumen' ? { hecho: [f('Marta ha cuadrado el inmovilizado.', 4)], falta: [f('Falta generar el borrador, que lo lleva Eva.', 4), f('El cliente tiene que mandar el recibo del seguro.', 2)], siguiente: f('Generar el borrador de cuentas.', 4) }
        : { tareas: [{ titulo: 'Llamar por el alquiler', detalle: null, persona: null, dia: dia(1).slice(0, 10), cliente: 'Bar de Mentira' }, { titulo: 'Mirar las nóminas', detalle: 'Antes de pagarlas.', persona: 'u2', dia: dia(6).slice(0, 10), cliente: null },
          { titulo: 'Pedir el certificado', detalle: null, persona: null, dia: null, cliente: 'Notaría Inventada' }] }
    return { data: { ok: true, propuesta, mensajes: 4, creado_at: new Date().toISOString() }, error: null }
  } },
  channel: () => { const c = { on: () => c, subscribe: () => c, unsubscribe: () => undefined }; return c }, removeChannel: () => undefined,
}
