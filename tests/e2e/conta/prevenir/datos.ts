// tests/e2e/conta/prevenir/datos.ts · SIM2 y SUB2 · Lo que contestaría la base, con clientes inventados (T11). En staging la lista de clientes la llena el CRM
// y no se escribe a mano: por eso las lecturas van sembradas aquí. Que las funciones de verdad contestan se mira aparte, en prevenir.spec.ts.
const id = (n: number) => `c0ffee00-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
export const [BAR, TALLER, FLORES, ACADEMIA, NUEVO] = [1, 2, 3, 4, 5].map(id)
const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString()
const dia = (dias: number) => hace(-dias).slice(0, 10)
const bien = { representacion: { n: 0 }, cartas_vencidas: { n: 0, ej: [] }, documentos: { n: 0, ej: [] }, sin_modelos: { n: 0 }, modelos: { n: 0, ej: [] }, recibidas_sin_pdf: { n: 0, eur: 0, de: 40, ej: [] }, recibidas_sin_datos: { n: 0, eur: 0, ej: [] },
  recibidas_repetidas: { n: 0, eur: 0, ej: [] }, recibidas_sin_apuntar: { n: 0, eur: 0, ej: [] }, numeracion: { n: null }, efectivo: { n: 0, eur: 0, ej: [] }, banco_sin_explicar: { n: null }, retenciones_sin_modelo: { n: 0, eur: 0, ej: [] },
  intracomunitarias_sin_349: { n: 0, eur: 0, ej: [] }, nominas_sin_pdf: { n: null }, contratos_vencidos: { n: null } }
const sinPapel = { n: 14, eur: 1843.2, de: 212, ej: ['Distribuciones Inventadas SL · F-1021 · 12/03/2025 · 1.210,00 €', 'Proveedor Inventado SA · 77 · 02/06/2025 · 484,00 €'] }
const cliente = (party_id: string, nombre: string, huecos: object, mas: object = {}) => ({ party_id, cliente: nombre, nif: null, con_libros: true, responsable_id: id(90), responsable: 'Ana Inventada', hecho_at: hace(2), fallo: null, huecos: { ...bien, ...huecos }, notas: {}, ...mas })
export const simulacros = () => [
  cliente(ACADEMIA, 'Academia Inventada', {}),
  cliente(BAR, 'Bar Inventado', { recibidas_sin_pdf: sinPapel, modelos: { n: 1, ej: ['Modelo 303 · 3T de 2025 · venció el 20/10/2025'] }, efectivo: { n: 2, eur: 2600, ej: ['Reformas Inventadas · 8 · 1.500,00 €', 'Factura emitida A-12 · 1.100,00 €'] }, documentos: { n: 1, ej: ['Escritura de constitución'] } }),
  cliente(FLORES, 'Flores Inventadas', { recibidas_sin_pdf: { ...sinPapel, n: 3, eur: 96.6 }, representacion: { n: 1 } }),
  cliente(NUEVO, 'Nuevo Inventado', {}, { hecho_at: null, huecos: {}, responsable_id: null, responsable: null }),
  cliente(TALLER, 'Taller Inventado', { recibidas_sin_pdf: { ...sinPapel, n: 6, eur: 510 }, numeracion: { n: 2, ej: ['Serie A de 2025 · 2 números: 14, 15'] } }),
]
const carta = (n: number, party_id: string, nombre: string, asunto: string) => ({ id: id(20 + n), party_id, cliente: nombre, nif: null, notificado: null, organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto, detalle: null, referencia: null,
  puesta_at: hace(10 + n), abrir_hasta: hace(n), estado: 'abierta', estado_origen: null, abierta_at: hace(9), abierta_por: null, plazo_hasta: dia(5), contestada_at: null, responsable_id: null, responsable: null, tarea_id: null, origen: 'manual', creado_at: hace(10), documentos: 0 })
export const buzon = () => ({ anteriores: 0, filas: [carta(1, BAR, 'Bar Inventado', 'Requerimiento de facturas recibidas de IVA'), carta(2, TALLER, 'Taller Inventado', 'Comprobación de IVA soportado')] })
const convocatoria = (numero: string, titulo: string, mas: object = {}) => ({ numero, titulo, organo: 'Consejería de Economía Inventada', administracion: 'COMUNIDAD INVENTADA', situacion: 'abierta', recibida_el: dia(-9), inicio: dia(-5), fin: dia(12), texto_inicio: null, texto_fin: null,
  presupuesto: 1500000, tipo: 'Concurrencia competitiva - canónica', finalidad: 'Comercio, turismo y pymes', instrumentos: ['SUBVENCIÓN Y ENTREGA DINERARIA SIN CONTRAPRESTACIÓN'], regiones: ['Zona inventada'], sectores: ['HOSTELERÍA'],
  bases_url: 'https://boletin.example/bases', sede_url: 'https://sede.example/ayudas', encajan: 1, mirar: 1, decision: null, nota: null, interesa_a: 0, ...mas })
export const subvenciones = () => ({ leida_at: hace(0), por_leer: 0, vivas: 640, clientes: 5, sin_cp: [{ party_id: NUEVO, cliente: 'Nuevo Inventado' }], sin_actividad: [], filas: [
  convocatoria('900001', 'Ayudas inventadas para modernizar bares y restaurantes'), convocatoria('900002', 'Bonos inventados para contratar a jóvenes', { fin: null, situacion: 'sin_fecha', texto_fin: '20 días hábiles desde su publicación', encajan: 4, mirar: 0, presupuesto: null }),
  convocatoria('900003', 'Ayudas inventadas de eficiencia energética', { situacion: 'proxima', inicio: dia(20), fin: dia(50) })] })
export const clientesDe = () => [{ party_id: BAR, cliente: 'Bar Inventado', nif: null, dudas: [], decision: null, nota: null, avisos: ['modelos'] }, { party_id: NUEVO, cliente: 'Nuevo Inventado', nif: null, dudas: ['codigo_postal', 'actividad'], decision: null, nota: null, avisos: [] }]
