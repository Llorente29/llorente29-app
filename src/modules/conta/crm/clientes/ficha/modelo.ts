// src/modules/conta/crm/clientes/ficha/modelo.ts
//
// CRM23 · Módulo 3 del mapa del CRM (Fichas), PR 3a: la FICHA 360 de un cliente, fiel a la maqueta aprobada por Julio el
// 14/12 (/mnt/project-files/crm_maquetas/modulo3/ficha_360_maqueta.html). Lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/ficha360.test.ts).
//
// De dónde sale cada cosa (aquí no se escribe nada; en Bitrix24, nunca):
//   · el cliente y su estado ESTIMADO: party + conta_crm_cliente_estado (CRM21);
//   · sus fichas en el CRM externo (empresa, contactos, prospectos, negociaciones, procesos): conta_crm_fuente;
//   · sus embudos y su línea de tiempo: conta_crm_registro de esas fichas (por su «tipo:id») y su conta_crm_actividad;
//   · lo que paga: la ficha de cobros de «Migrar Cegid» (G04, modeloFicha), sin duplicar su cálculo (ver LoQuePaga.tsx);
//   · CRM24 (PR 3b): sus notas y llamadas (conta_crm_cliente_nota, con la fijada arriba) y sus tareas colgadas del
//     cliente (conta_crm_tarea.party_id), además de las de sus fichas de embudo.
//
// Regla 7: la ficha no esconde filas. La línea de tiempo enseña las últimas N y dice cuántas hay.

export interface FilaEstado360 {
  party_id: string
  estado: 'activo' | 'inactivo'
  estimado: boolean
  revisar: boolean
  porque: string
  cobro_al_mes: number | string | null
  solo_renta: boolean
  solo_renta_porque: string | null
  fuentes: number
  calculado_at: string | null
}

export interface FilaParty { id: string; name: string | null; tax_id: string | null; archived_at: string | null; created_at: string | null; source: string | null }

export interface FilaFuente {
  tipo: string
  externo_id: string
  nombre: string | null
  nif: string | null
  correo: string | null
  telefono: string | null
  url: string | null
  como: string | null
  visto_at: string | null
  creado_externo: string | null
  borrado_externo_at: string | null
}

export interface FilaDuplicado { id: string; clase: 'confirmar' | 'revisar' | 'relacion'; a_party: string | null; b_party: string | null; motivo: string; papel: string | null }

export interface FilaRegistro {
  id: string
  externo_id: string | null
  externo_url: string | null
  titulo: string | null
  importe: number | string | null
  paso_desde: string | null
  creado_at: string | null
  archivado_at: string | null
  embudo: { nombre: string | null } | null
  paso: { nombre: string | null; orden: number | null; cierre: string | null } | null
  /** El tipo de ficha: «tramite» es un trámite propio de Sumied (BTAR). */
  objeto?: { clave: string | null } | null
}

export interface FilaActividad { id: string; registro_id: string; tipo: string; origen: string | null; datos: Record<string, unknown> | null; at: string }

export interface FilaTarea { id: string; registro_id: string | null; titulo: string; vence_at: string | null; estado: string | null; hecha_at: string | null; responsable_id?: string | null; pausa_suspension_id?: string | null; esperando_motivo?: string | null }

/** Una nota o llamada apuntada en la ficha (CRM24), o lo que apunta Sumied (tipo «sistema»: el alta, por ejemplo). */
export interface FilaNota { id: string; tipo: 'nota' | 'llamada' | 'sistema'; texto: string; fijada: boolean; autor_id: string | null; creado_at: string; editado_at: string | null }

// ── Las fichas del CRM externo ───────────────────────────────────────────────

/** El nombre de cada tipo de ficha de Bitrix24, en palabras de despacho. Los procesos sin nombre conocido, con su número. */
export function nombreDeTipo(tipo: string, varios = false): string {
  const n: Record<string, [string, string]> = {
    company: ['Empresa', 'Empresas'], contact: ['Contacto', 'Contactos'], lead: ['Prospecto', 'Prospectos'],
    deal: ['Negociación', 'Negociaciones'], t1032: ['Renta', 'Rentas'], t170: ['Cuentas anuales', 'Cuentas anuales'],
    tramite: ['Trámite', 'Trámites'],
  }
  const x = n[tipo]
  if (x) return varios ? x[1] : x[0]
  const proceso = /^t(\d+)$/.exec(tipo)
  return proceso ? `Proceso ${proceso[1]}` : tipo
}

const ORDEN_TIPOS = ['company', 'contact', 'lead', 'deal', 't1032', 't170']
const pesoTipo = (t: string) => { const i = ORDEN_TIPOS.indexOf(t); return i < 0 ? ORDEN_TIPOS.length : i }

/** La clave con la que conta_crm_registro guarda una ficha copiada del CRM externo («deal:123»). */
export const claveDeRegistro = (f: Pick<FilaFuente, 'tipo' | 'externo_id'>) => `${f.tipo}:${f.externo_id}`

export interface ResumenCrm { tipo: string; etiqueta: string; cuantas: number; borradas: number }

/** Cuántas fichas de cada tipo tiene el cliente en el CRM externo (las borradas allí, aparte: no se esconden). */
export function resumenCrm(fuentes: readonly FilaFuente[]): ResumenCrm[] {
  const m = new Map<string, ResumenCrm>()
  for (const f of fuentes) {
    const r = m.get(f.tipo) ?? { tipo: f.tipo, etiqueta: '', cuantas: 0, borradas: 0 }
    if (f.borrado_externo_at) r.borradas++; else r.cuantas++
    m.set(f.tipo, r)
  }
  return [...m.values()].map((r) => ({ ...r, etiqueta: nombreDeTipo(r.tipo, r.cuantas + r.borradas !== 1) }))
    .sort((a, b) => pesoTipo(a.tipo) - pesoTipo(b.tipo) || a.tipo.localeCompare(b.tipo))
}

export interface DatosClave { nif: string | null; telefonos: string[]; correos: string[]; enlaceCrm: string | null; empresaCrm: string | null }

const unicos = (xs: (string | null | undefined)[]) => {
  const vistos = new Set<string>(); const fuera: string[] = []
  for (const x of xs) {
    const v = x?.trim()
    if (!v) continue
    const k = v.toLowerCase().replace(/[\s.-]/g, '')
    if (vistos.has(k)) continue
    vistos.add(k); fuera.push(v)
  }
  return fuera
}

/** Teléfonos y correos del cliente: primero los de su empresa en el CRM, luego los de sus contactos. Sin repetir. */
export function datosClave(party: FilaParty | null, fuentes: readonly FilaFuente[]): DatosClave {
  const vivas = fuentes.filter((f) => !f.borrado_externo_at)
  const empresas = vivas.filter((f) => f.tipo === 'company')
  const contactos = vivas.filter((f) => f.tipo === 'contact')
  const orden = [...empresas, ...contactos]
  const empresa = empresas[0] ?? null
  return {
    nif: party?.tax_id?.trim() || empresa?.nif?.trim() || null,
    telefonos: unicos(orden.map((f) => f.telefono)),
    correos: unicos(orden.map((f) => f.correo)),
    enlaceCrm: empresa?.url ?? contactos[0]?.url ?? null,
    empresaCrm: empresa ? empresa.externo_id : null,
  }
}

// ── Relaciones ───────────────────────────────────────────────────────────────

export interface Relacion { clave: string; nombre: string; papel: string; detalle: string; url: string | null; otraFicha: string | null; tono: 'gris' | 'violeta' | 'ambar' }

const PAPEL: Record<string, string> = { administrador: 'Administrador o socio', familia: 'Familia' }

/**
 * Las personas y fichas que rodean al cliente: sus contactos en el CRM externo y las otras fichas de cliente con las que
 * comparte teléfono o correo (relación) o que podrían ser la misma (duplicado). Unir o descartar es del PR 4: aquí se ve.
 */
export function relaciones(partyId: string, fuentes: readonly FilaFuente[], duplicados: readonly FilaDuplicado[], nombres: ReadonlyMap<string, string>): Relacion[] {
  const fuera: Relacion[] = []
  for (const f of fuentes) {
    if (f.tipo !== 'contact' || f.borrado_externo_at) continue
    fuera.push({
      clave: `c:${f.externo_id}`, nombre: f.nombre?.trim() || `Contacto ${f.externo_id}`, papel: 'Contacto',
      detalle: [f.telefono, f.correo].filter(Boolean).join(' · ') || 'Sin teléfono ni correo', url: f.url, otraFicha: null, tono: 'gris',
    })
  }
  for (const d of duplicados) {
    const otra = d.a_party === partyId ? d.b_party : d.a_party
    if (!otra || otra === partyId) continue
    const nombre = nombres.get(otra) ?? 'Otra ficha de cliente'
    if (d.clase === 'relacion') {
      fuera.push({ clave: `d:${d.id}`, nombre, papel: d.papel ? PAPEL[d.papel] ?? d.papel : 'Relación', detalle: d.motivo, url: null, otraFicha: otra, tono: 'violeta' })
    } else {
      fuera.push({ clave: `d:${d.id}`, nombre, papel: d.clase === 'confirmar' ? 'Posible duplicado' : 'Duplicado a revisar', detalle: d.motivo, url: null, otraFicha: otra, tono: 'ambar' })
    }
  }
  return fuera
}

// ── Embudos ──────────────────────────────────────────────────────────────────

export interface EmbudoDelCliente { id: string; embudo: string; titulo: string; paso: string; abierto: boolean; cierre: string | null; desde: string | null; importe: number | null; url: string | null }

const aNumero = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** Sus fichas en embudos: las abiertas primero (las más recientes arriba), luego las cerradas. Ninguna se esconde. */
export function embudosDelCliente(registros: readonly FilaRegistro[]): EmbudoDelCliente[] {
  return registros.filter((r) => !r.archivado_at).map((r) => ({
    id: r.id, embudo: r.embudo?.nombre?.trim() || 'Embudo', titulo: r.titulo?.trim() || 'Sin título', paso: r.paso?.nombre?.trim() || 'Sin paso',
    abierto: !r.paso?.cierre, cierre: r.paso?.cierre ?? null, desde: r.paso_desde ?? r.creado_at, importe: aNumero(r.importe), url: r.externo_url,
  })).sort((a, b) => Number(b.abierto) - Number(a.abierto) || (b.desde ?? '').localeCompare(a.desde ?? ''))
}

// ── La línea de tiempo ───────────────────────────────────────────────────────

/** Ficha v4 · PR 2: «cobro» y «documento», para los filtros de la maqueta (Mensajes, Notas, Tareas, Cobros, Documentos). */
export type ClaseMomento = 'conversacion' | 'nota' | 'tarea' | 'cobro' | 'documento' | 'crm' | 'cambio'
export interface Momento {
  id: string; at: string; clase: ClaseMomento; titulo: string; texto: string | null; de: string | null
  /** Solo las notas de la ficha (CRM24): para fijarlas o borrarlas desde la línea de tiempo. */
  nota?: { id: string; tipo: FilaNota['tipo']; fijada: boolean; autorId: string | null }
  /** D4 (19/12) · Lo que dejó la copia al importar (origen copia_bitrix, accion creada): lo único que se pliega. */
  importado?: boolean
  /** Un «cambio»: los campos que cambió (para apartar los técnicos, v4/momentosReales.ts: sinCambiosTecnicos). */
  campos?: string[]
  /** Revisión 2 (20/12) · Facturas y notas de cargo: texto llano bajo el título (sin caja) y el icono tintado suave, como la maqueta. */
  llano?: boolean
}

export const FILTROS_TIEMPO: { id: 'todo' | ClaseMomento; etiqueta: string }[] = [
  { id: 'todo', etiqueta: 'Todo' },
  { id: 'conversacion', etiqueta: 'Conversaciones' },
  { id: 'nota', etiqueta: 'Notas y llamadas' },
  { id: 'tarea', etiqueta: 'Tareas' },
  { id: 'crm', etiqueta: 'Bitrix24' },
  { id: 'cambio', etiqueta: 'Cambios' },
]

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Una fila de conta_crm_actividad, en una frase. Lo que no se sabe pintar sale igual, con su tipo (no se esconde). */
export function momentoDe(a: FilaActividad, titulos: ReadonlyMap<string, string>): Momento {
  const d = a.datos ?? {}
  const de = titulos.get(a.registro_id) ?? null
  const base = { id: a.id, at: a.at, de }
  switch (a.tipo) {
    case 'correo_entrada': return { ...base, clase: 'conversacion', titulo: `Correo recibido${txt(d.de) ? ` de ${txt(d.de)}` : ''}`, texto: [txt(d.asunto), txt(d.texto)].filter(Boolean).join(' · ') || null }
    case 'correo_salida': return { ...base, clase: 'conversacion', titulo: `Correo enviado${txt(d.buzon) ? ` desde ${txt(d.buzon)}` : ''}`, texto: [txt(d.asunto), txt(d.texto)].filter(Boolean).join(' · ') || null }
    case 'wa_entrada': return { ...base, clase: 'conversacion', titulo: 'WhatsApp recibido', texto: txt(d.texto) }
    case 'wa_salida': {
      const p = d.plantilla && typeof d.plantilla === 'object' ? txt((d.plantilla as Record<string, unknown>).nombre) : null
      return { ...base, clase: 'conversacion', titulo: 'WhatsApp enviado', texto: txt(d.texto) ?? (p ? `Plantilla «${p}»` : null) }
    }
    case 'nota': return { ...base, clase: 'conversacion', titulo: 'Nota', texto: txt(d.texto) }
    case 'tarea': {
      const accion = txt(d.accion)
      const verbo = accion === 'hecha' ? 'Tarea hecha' : accion === 'creada' ? 'Tarea creada' : 'Tarea'
      return { ...base, clase: 'tarea', titulo: `${verbo}: ${txt(d.titulo) ?? 'sin título'}`, texto: null }
    }
    case 'sistema': {
      const desdeCrm = a.origen === 'copia_bitrix'
      const accion = txt(d.accion)
      // BCOP · Un comentario de la ficha en Bitrix24, traído por la copia.
      if (desdeCrm && d.comentario_bitrix) {
        const n = typeof d.ficheros === 'number' ? d.ficheros : 0
        return { ...base, clase: 'crm', titulo: `Comentario${txt(d.autor) ? ` de ${txt(d.autor)}` : ''} en Bitrix24`,
          texto: [txt(d.texto), n > 0 ? `${n === 1 ? 'Lleva un fichero' : `Lleva ${n} ficheros`}, en Bitrix24.` : null].filter(Boolean).join('\n') || null }
      }
      return { ...base, clase: desdeCrm ? 'crm' : 'cambio', titulo: (!accion && txt(d.texto)) || `${accion === 'creada' ? 'Creada' : 'Cambio'}${desdeCrm ? ' en Bitrix24' : ''}: ${txt(d.titulo) ?? de ?? 'ficha'}`, texto: null,
        ...(desdeCrm && accion === 'creada' ? { importado: true } : {}) }
    }
    case 'cambio': {
      const campos = d.cambios && typeof d.cambios === 'object' ? Object.keys(d.cambios as object) : []
      const que = campos.map((c) => (c === 'paso_id' ? 'el paso' : c === 'archivado_at' ? 'archivada' : c === 'responsable_id' ? 'el responsable' : c)).join(', ')
      return { ...base, clase: a.origen === 'copia_bitrix' ? 'crm' : 'cambio', titulo: `${a.origen === 'copia_bitrix' ? 'Cambio en Bitrix24' : 'Cambio'}${que ? `: ${que}` : ''}`, texto: null, campos }
    }
    default: return { ...base, clase: 'cambio', titulo: a.tipo, texto: null }
  }
}

/** Una nota o llamada de la ficha, como momento. «de» es quien la escribió (o Sumied). */
export function momentoDeNota(n: FilaNota, autores: ReadonlyMap<string, string>): Momento {
  const titulo = n.tipo === 'llamada' ? 'Llamada' : n.tipo === 'sistema' ? 'Sumied' : 'Nota'
  const quien = n.tipo === 'sistema' ? null : n.autor_id ? autores.get(n.autor_id) ?? 'Alguien del equipo' : null
  return {
    id: `n:${n.id}`, at: n.creado_at, clase: 'nota', titulo: `${titulo}${quien ? ` de ${quien}` : ''}${n.editado_at ? ' (cambiada)' : ''}`,
    texto: n.texto, de: null, nota: { id: n.id, tipo: n.tipo, fijada: n.fijada, autorId: n.autor_id },
  }
}

export function lineaDeTiempo(actividad: readonly FilaActividad[], registros: readonly FilaRegistro[], notas: readonly FilaNota[] = [], autores: ReadonlyMap<string, string> = new Map(), cobro: readonly Momento[] = []): Momento[] {
  const titulos = new Map(registros.map((r) => [r.id, `${r.embudo?.nombre?.trim() || 'Ficha'} · ${r.titulo?.trim() || 'sin título'}`]))
  return [...actividad.map((a) => momentoDe(a, titulos)), ...notas.map((n) => momentoDeNota(n, autores)), ...cobro]
    .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
}

/** La nota fijada, que va arriba de la línea de tiempo (solo hay una). */
export const notaFijada = (ms: readonly Momento[]): Momento | null => ms.find((m) => m.nota?.fijada) ?? null

export function contarMomentos(ms: readonly Momento[]): Record<'todo' | ClaseMomento, number> {
  const n = { todo: ms.length, conversacion: 0, nota: 0, tarea: 0, cobro: 0, documento: 0, crm: 0, cambio: 0 }
  for (const m of ms) n[m.clase]++
  return n
}

const MADRID = 'Europe/Madrid'
const diaMadrid = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: MADRID })

/** Los grupos por día, en hora de Madrid (regla 4): «Hoy», «Ayer» y luego la fecha. */
export function porDias(ms: readonly Momento[], ahora: Date): { dia: string; titulo: string; momentos: Momento[] }[] {
  const hoy = diaMadrid(ahora.toISOString())
  const ayer = diaMadrid(new Date(ahora.getTime() - 86_400_000).toISOString())
  const grupos: { dia: string; titulo: string; momentos: Momento[] }[] = []
  for (const m of ms) {
    const dia = diaMadrid(m.at)
    let g = grupos[grupos.length - 1]
    if (!g || g.dia !== dia) {
      const titulo = dia === hoy ? 'Hoy' : dia === ayer ? 'Ayer'
        : new Date(m.at).toLocaleDateString('es-ES', { timeZone: MADRID, day: 'numeric', month: 'long', year: dia.slice(0, 4) === hoy.slice(0, 4) ? undefined : 'numeric' })
      g = { dia, titulo, momentos: [] }
      grupos.push(g)
    }
    g.momentos.push(m)
  }
  return grupos
}

export const horaMadrid = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { timeZone: MADRID, hour: '2-digit', minute: '2-digit' })

/** «hace 3 días», para «Último contacto». */
export function haceCuanto(iso: string | null, ahora: Date): string | null {
  if (!iso) return null
  const dias = Math.floor((new Date(diaMadrid(ahora.toISOString())).getTime() - new Date(diaMadrid(iso)).getTime()) / 86_400_000)
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  if (dias < 31) return `hace ${dias} días`
  const meses = Math.floor(dias / 30)
  return meses < 12 ? `hace ${meses} ${meses === 1 ? 'mes' : 'meses'}` : `hace ${Math.floor(meses / 12)} ${meses < 24 ? 'año' : 'años'}`
}

// ── Las cifras de arriba ─────────────────────────────────────────────────────

export interface Cifras { alMes: number | null; tareasAbiertas: number; tareasVencidas: number; ultimoContacto: string | null; embudosAbiertos: number; fichasCrm: number }

export function cifras(estado: FilaEstado360 | null, tareas: readonly FilaTarea[], momentos: readonly Momento[], embudos: readonly EmbudoDelCliente[], fuentes: readonly FilaFuente[], ahora: Date): Cifras {
  const abiertas = tareas.filter((t) => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada')
  const ultima = momentos.find((m) => m.clase === 'conversacion' || m.nota?.tipo === 'llamada')?.at ?? null
  return {
    alMes: aNumero(estado?.cobro_al_mes ?? null),
    tareasAbiertas: abiertas.length,
    tareasVencidas: abiertas.filter((t) => t.vence_at && t.vence_at < ahora.toISOString()).length,
    ultimoContacto: ultima,
    embudosAbiertos: embudos.filter((e) => e.abierto).length,
    fichasCrm: fuentes.filter((f) => !f.borrado_externo_at).length,
  }
}

/**
 * Lo que la maqueta dibuja y aún no existe en Sumied. Se enseña como «Próximamente», sin inventar datos: cada pieza dice
 * qué hará y en qué paso llega. Si una pasa a existir, sale de aquí.
 */
export const PROXIMAMENTE: { id: string; titulo: string; que: string }[] = [
  { id: 'enviar', titulo: 'WhatsApp y correo desde la ficha', que: 'Enviarlos sin salir del cliente; hoy se envían desde la Bandeja, con su conversación.' },
  { id: 'menciones', titulo: 'Avisar y adjuntar en las notas', que: '@ para avisar a alguien del equipo y adjuntar archivos a una nota.' },
  { id: 'ia', titulo: 'Resumen y siguiente paso con IA', que: 'Lo importante de los últimos 90 días y qué hacer ahora; preguntar a la IA por el cliente.' },
  { id: 'obligaciones', titulo: 'Obligaciones del trimestre', que: 'Modelos del trimestre con su estado (presentado, faltan datos, en plazo).' },
  { id: 'pedido', titulo: 'Le hemos pedido', que: 'Documentos pedidos por enlace sin contraseña, con recordatorio solo.' },
  { id: 'documentos', titulo: 'Documentos y firma electrónica', que: 'Sus documentos y la hoja de encargo firmada.' },
  { id: 'rentabilidad', titulo: 'Horas y rentabilidad', que: 'Euros por hora y riesgo de baja: piden apuntar horas, que aún no existe.' },
  { id: 'borme', titulo: 'Datos del BORME', que: 'Capital, administradores y cuentas depositadas, de fuentes públicas.' },
  { id: 'campos', titulo: 'Personalizar la ficha', que: 'Añadir campos, ordenar y ocultar, y los campos del sector (PR 5).' },
]
