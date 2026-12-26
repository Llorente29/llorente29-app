// TRR1 · El trabajo que se repite, con clientes de mentira. ?vacio=1: aún no hay ninguno puesto. Crear, apartar y cambiar de modo lo cambian aquí, en memoria.
type Fila = Record<string, unknown>
const vacio = new URLSearchParams(location.search).has('vacio')
const base = { cadencia: null, servicios: [], cada: null, dia: null, mes_despues: 0, dias_antes: 3, nace_dias: 25, area: 'fiscal', modo: 'propone', modo_por: null, modo_at: null, plantilla_archivada: false,
  ultima_at: null, ultima_n: null, ultimo_error: null, abiertas: 0, vencidas: 0, hechas: 0, fuera: [] as Fila[] }
const reglas: Fila[] = vacio ? [] : [
  { ...base, id: 'r303', plantilla_id: 'pl1', nombre: 'IVA trimestral (303)', toca: 'modelo', modelo: '303', cadencia: 'quarterly', fuera: [{ party_id: 'c9', cliente: 'Taller Inventado SL' }] },
  { ...base, id: 'r111', plantilla_id: 'pl2', nombre: 'Retenciones de trabajo y profesionales (111)', toca: 'modelo', modelo: '111', modo: 'sola', modo_por: 'Persona Inventada', abiertas: 6, vencidas: 1, hechas: 20 },
  { ...base, id: 'rnom', plantilla_id: 'pl3', nombre: 'Nóminas del mes', toca: 'servicio', modelo: null, servicios: ['s1'], cada: 'mes', dia: 31, dias_antes: 0, nace_dias: 11, area: 'laboral', modo: 'sola', hechas: 40 },
  { ...base, id: 'r347', plantilla_id: 'pl4', nombre: 'Operaciones con terceros (347)', toca: 'modelo', modelo: '347', nace_dias: 45, modo: 'parada' },
]
const NOMBRES = ['Bar de Mentira SL', 'Clínica Imaginaria SLP', 'Construcciones Ficticias SA', 'Ejemplo y Asociados SL', 'Floristería Supuesta SL', 'Imprenta Inexistente SL', 'Joyería Hipotética SL', 'Librería Figurada SL', 'Mudanzas Fingidas SL', 'Óptica Aparente SL', 'Panadería Simulada SL', 'Zapatería Irreal SL']
const GENTE = [['u1', 'Persona Inventada'], ['u2', 'Otra Inventada'], [null, null]]
const una = (r: string, i: number, clave: string, periodo: string, plazo: string | null, vence: string, nace: string, situacion = 'toca', parecida: string | null = null): Fila =>
  ({ trabajo_id: r, party_id: `c${i}`, cliente: NOMBRES[i], clave, periodo, plazo, vence, nace, situacion, parecida, para: GENTE[i === 4 ? 2 : i % 2][0], para_nombre: GENTE[i === 4 ? 2 : i % 2][1] })
let filas: Fila[] = vacio ? [] : [
  ...NOMBRES.slice(0, 9).map((_, i) => una('r303', i, '303 4T 2026', '4T 2026', '2027-02-01', '2027-01-27', '2026-12-20')),
  una('r303', 10, '303 4T 2026', '4T 2026', '2027-02-01', '2027-01-27', '2026-12-20', 'ya_tiene', 'Preparar IVA 4T'), una('r303', 11, '303 4T 2026', '4T 2026', '2027-02-01', '2027-01-27', '2026-12-20', 'suspendido'),
  ...NOMBRES.slice(0, 6).map((_, i) => una('r111', i, '111 4T 2026', '4T 2026', '2027-01-20', '2027-01-15', '2027-01-04', 'luego')),
  ...NOMBRES.slice(2, 7).map((_, i) => una('rnom', i, 'mes 01 2027', 'enero 2027', null, '2027-01-29', '2027-01-18', 'luego')),
]
const regla = (id: unknown) => reglas.find((r) => r.id === id)!
export const RPC_TRABAJO: Record<string, (a: Fila) => unknown> = {
  conta_crm_trabajos: () => structuredClone({ hoy: '2026-12-26', reglas, filas, clientes: 140, sin_modelos: vacio ? 0 : 23,
    servicios: [{ id: 's1', nombre: 'Gestión laboral', empresa: 'Asesoría Inventada', clientes: 5 }, { id: 's2', nombre: 'Contabilidad', empresa: 'Asesoría Inventada', clientes: 31 }],
    modelos: [{ modelo: '303', cadencia: 'quarterly', clientes: 12 }, { modelo: '303', cadencia: 'monthly', clientes: 2 }, { modelo: '111', cadencia: 'quarterly', clientes: 6 }, { modelo: '347', cadencia: 'annual', clientes: 11 }] }),
  conta_crm_trabajo_guardar: ({ p_id, p_datos }) => { const d = p_datos as Fila
    if (p_id) { Object.assign(regla(p_id), d); return p_id }
    const id = `r${reglas.length + 1}n`; reglas.push({ ...base, ...d, id, nombre: `Trabajo añadido ${reglas.length + 1}`, fuera: [] }); return id },
  conta_crm_trabajo_modo: ({ p_id, p_modo }) => { if (p_modo === 'quitar') reglas.splice(reglas.indexOf(regla(p_id)), 1); else Object.assign(regla(p_id), { modo: p_modo, modo_por: 'Persona Inventada' }); return null },
  conta_crm_trabajo_cliente: ({ p_id, p_party, p_fuera }) => { const r = regla(p_id), f = filas.find((x) => x.trabajo_id === p_id && x.party_id === p_party)
    r.fuera = p_fuera ? [...r.fuera as Fila[], { party_id: p_party, cliente: f?.cliente }] : (r.fuera as Fila[]).filter((x) => x.party_id !== p_party); if (f) f.situacion = p_fuera ? 'fuera' : 'toca'; return null },
  conta_crm_trabajo_crear: ({ p_trabajo, p_claves }) => { const cs = p_claves as Fila[], van = filas.filter((f) => f.trabajo_id === p_trabajo && cs.some((c) => c.party_id === f.party_id && c.clave === f.clave))
    filas = filas.filter((f) => !van.includes(f)); regla(p_trabajo).abiertas = van.length
    return { creadas: van.length, sin_nadie: van.filter((f) => !f.para).length, personas: new Set(van.map((f) => f.para).filter(Boolean)).size, lote: 'l1', fallos: [] } },
  conta_crm_trabajo_deshacer: () => ({ quitadas: 8, siguen: 0 }),
}
