// src/modules/conta/crm/equipo/api.ts
//
// CRM08 · El equipo, con la foto de cada persona firmada para una hora (el bucket conta-crm es privado; la política
// conta_crm_equipo_leer deja leer <cuenta>/equipo/ a quien es de la cuenta).
// CRM16 · Y los departamentos propios: el árbol, la correspondencia con los de Bitrix24 y el de cada persona.
// CRM17 · Y los roles del CRM: leerlos (con cuánta gente tiene cada uno), crear, cambiar y quitar.
// CRM18 · Y las colas: leerlas (con la carga de cada persona y a quién le toca lo siguiente), montarlas, quitarlas
// (con deshacer) y la pausa de cada persona.
// CRM15 · Y montarlo: alta (con entrada a Sumied si se pide, por conta-usuarios, como Administración › Usuarios),
// cambios, unión con Bitrix24, baja con traspaso y deshacerla. La base comprueba que quien llama es administrador del
// CRM; aquí solo se llama.
import { supabase } from '@/lib/supabase'
import { hayBase, rpc, tabla } from '@/modules/conta/services/bd'
import type { FilaEquipo, FilaOtroCorreo, LoSuyo, PersonaEquipo, ResultadoBaja, RolCrm } from '@/modules/conta/crm/equipo/modelo'
import type { DatosRol, RolDef } from '@/modules/conta/crm/equipo/roles'
import type { Colas, DatosCola } from '@/modules/conta/crm/equipo/colas'
import type { DatosAusencia, Horarios, Tramo } from '@/modules/conta/crm/equipo/horarios'
import { conDepartamentosPropios, type AsignacionDepartamento, type Departamento, type DepartamentoBitrix } from '@/modules/conta/crm/equipo/departamentos'
import type { Area, FichaPersona, Organigrama, Papel } from '@/modules/conta/crm/equipo/organigrama'
import type { DatosMontar, Plan, ResultadoMontar } from '@/modules/conta/crm/equipo/montar'
import type { AMano, AreaCartera, Carteras, ClienteCartera, RestoA } from '@/modules/conta/crm/equipo/carteras'

const BUCKET = 'conta-crm'
const UNA_HORA = 3600

export async function leerEquipo(cuenta: string): Promise<PersonaEquipo[]> {
  // CRM16 · Con los departamentos propios (si el despacho tiene): cada persona en el suyo.
  const [crudas, deps, asignados] = await Promise.all([
    rpc<FilaEquipo[]>('conta_crm_personas', { p_cuenta: cuenta }),
    rpc<Departamento[]>('conta_crm_departamentos', { p_cuenta: cuenta }),
    rpc<AsignacionDepartamento[]>('conta_crm_persona_departamentos', { p_cuenta: cuenta }),
  ])
  const filas = conDepartamentosPropios(crudas ?? [], deps ?? [], asignados ?? [])
  const rutas = filas.map((f) => f.foto_ruta).filter((r): r is string => !!r)
  const firmadas = new Map<string, string>()
  if (rutas.length) {
    hayBase()
    // Una foto que no se puede firmar no para la pantalla: sale con sus iniciales.
    const { data } = await supabase!.storage.from(BUCKET).createSignedUrls(rutas, UNA_HORA)
    for (const d of data ?? []) if (d.path && d.signedUrl) firmadas.set(d.path, d.signedUrl)
  }
  return filas.map((f) => ({ ...f, foto: f.foto_ruta ? firmadas.get(f.foto_ruta) ?? null : null }))
}

export function puedoMontarEquipo(cuenta: string): Promise<boolean> {
  return rpc<boolean>('conta_crm_puedo_equipo', { p_cuenta: cuenta }).then((v) => v === true)
}

export interface DatosPersona {
  nombre?: string | null; correo?: string | null; movil?: string | null; cargo?: string | null; foto_ruta?: string | null
  user_id?: string | null; bitrix_id?: string | null; rol?: RolCrm | null
}

export function guardarPersona(cuenta: string, persona: string | null, datos: DatosPersona): Promise<{ id: string; clave: string; nueva: boolean; texto: string }> {
  return rpc('conta_crm_persona_guardar', { p_cuenta: cuenta, p_persona: persona, p_datos: datos })
}

export function leerOtrosCorreos(cuenta: string): Promise<FilaOtroCorreo[]> {
  return rpc<FilaOtroCorreo[]>('conta_crm_personas_correos', { p_cuenta: cuenta })
}

/** Sin ficha propia todavía (`persona` null), `base` dice de quién crearla. */
export function ponerOtroCorreo(cuenta: string, persona: string | null, base: DatosPersona, correo: string): Promise<{ id: string; clave: string; correo: string }> {
  return rpc('conta_crm_persona_correo_poner', { p_cuenta: cuenta, p_persona: persona, p_base: base, p_correo: correo })
}

export function quitarOtroCorreo(cuenta: string, persona: string, correo: string): Promise<{ correo: string }> {
  return rpc('conta_crm_persona_correo_quitar', { p_cuenta: cuenta, p_persona: persona, p_correo: correo })
}

export function leerLoSuyo(cuenta: string, userId: string): Promise<LoSuyo> {
  return rpc<LoSuyo>('conta_crm_persona_lo_suyo', { p_cuenta: cuenta, p_user: userId })
}

export function darDeBaja(cuenta: string, clave: string, a: string | null): Promise<ResultadoBaja> {
  return rpc<ResultadoBaja>('conta_crm_persona_baja', { p_cuenta: cuenta, p_clave: clave, p_a: a })
}

export function deshacerBaja(cuenta: string, persona: string): Promise<{ id: string; vuelven: number; se_quedan: number }> {
  return rpc('conta_crm_persona_deshacer_baja', { p_cuenta: cuenta, p_persona: persona })
}

/** Administración › Usuarios (conta-usuarios): crear, baja y alta. El mismo usuario que se ve allí. */
async function usuarios<T>(accion: string, cuerpo: Record<string, unknown>): Promise<T> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-usuarios', { body: { accion, ...cuerpo } })
  if (error) {
    let texto = 'No se ha podido guardar el usuario de Sumied.'
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) texto = j.error } catch { /* el texto de siempre */ }
    throw new Error(texto)
  }
  return data as T
}

export interface UsuarioCreado { usuario: { id: string; numero: number; user_id: string }; texto: string }

export function crearUsuarioSumied(cuenta: string, d: { nombre: string; clave: string; correo?: string | null; cargo?: string | null }): Promise<UsuarioCreado> {
  return usuarios<UsuarioCreado>('crear', { account_id: cuenta, nombre: d.nombre, clave: d.clave, correo: d.correo || null, cargo: d.cargo || null, rol: 'worker' })
}

export function quitarEntrada(cuenta: string, usuarioId: string): Promise<{ texto: string }> {
  return usuarios('baja', { account_id: cuenta, id: usuarioId })
}

export function devolverEntrada(cuenta: string, usuarioId: string): Promise<{ texto: string }> {
  return usuarios('alta', { account_id: cuenta, id: usuarioId })
}

/** La foto, en cuadrado de 320 px y JPEG, a <cuenta>/equipo/p-<al azar>.jpg. Devuelve la ruta. */
export async function subirFoto(cuenta: string, archivo: File): Promise<string> {
  hayBase()
  if (!archivo.type.startsWith('image/')) throw new Error('Elige una imagen (JPG, PNG…).')
  if (archivo.size > 15 * 1024 * 1024) throw new Error('La imagen pesa más de 15 MB.')
  const cuadrada = await recortar(archivo, 320)
  const ruta = `${cuenta}/equipo/p-${crypto.randomUUID()}.jpg`
  const { error } = await supabase!.storage.from(BUCKET).upload(ruta, cuadrada, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(`No se ha podido subir la foto: ${error.message}`)
  return ruta
}

async function recortar(archivo: File, lado: number): Promise<Blob> {
  const img = await createImageBitmap(archivo)
  const m = Math.min(img.width, img.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = lado; lienzo.height = lado
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('Este navegador no deja preparar la foto.')
  ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, lado, lado)
  img.close()
  return await new Promise<Blob>((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se ha podido preparar la foto.'))), 'image/jpeg', 0.86))
}

// ── CRM16 · Departamentos ──────────────────────────────────────────────────────────────────────────────────────────

export interface LosDepartamentos { propios: Departamento[]; asignados: AsignacionDepartamento[]; bitrix: DepartamentoBitrix[] }

export async function leerDepartamentos(cuenta: string): Promise<LosDepartamentos> {
  const [propios, asignados, bx] = await Promise.all([
    rpc<Departamento[]>('conta_crm_departamentos', { p_cuenta: cuenta }),
    rpc<AsignacionDepartamento[]>('conta_crm_persona_departamentos', { p_cuenta: cuenta }),
    tabla('conta_crm_bitrix_departamento').select('bitrix_id, nombre, padre, orden').eq('account_id', cuenta),
  ])
  if (bx.error) throw new Error(bx.error.message)
  return { propios: propios ?? [], asignados: asignados ?? [], bitrix: (bx.data ?? []) as DepartamentoBitrix[] }
}

export interface DatosDepartamento { nombre?: string; padre_id?: string | null; responsable?: string | null; orden?: number }

export function guardarDepartamento(cuenta: string, id: string | null, datos: DatosDepartamento): Promise<{ id: string; nuevo: boolean; texto: string }> {
  const d: Record<string, unknown> = { ...datos }
  if ('padre_id' in datos) d.padre_id = datos.padre_id ?? ''
  if ('responsable' in datos) d.responsable = datos.responsable ?? ''
  return rpc('conta_crm_departamento_guardar', { p_cuenta: cuenta, p_id: id, p_datos: d })
}

export function borrarDepartamento(cuenta: string, id: string, pasarA: string | null): Promise<{ id: string; personas: number; hijos: number; texto: string }> {
  return rpc('conta_crm_departamento_borrar', { p_cuenta: cuenta, p_id: id, p_pasar_a: pasarA })
}

export function deshacerBorrarDepartamento(cuenta: string, id: string): Promise<{ id: string; vuelven: number; texto: string }> {
  return rpc('conta_crm_departamento_deshacer_borrar', { p_cuenta: cuenta, p_id: id })
}

export function ponerDepartamento(cuenta: string, clave: string, departamento: string | null): Promise<{ persona: string; texto: string }> {
  return rpc('conta_crm_persona_departamento', { p_cuenta: cuenta, p_clave: clave, p_departamento: departamento })
}

export function corresponderBitrix(cuenta: string, bitrixId: string, departamento: string | null): Promise<{ texto: string }> {
  return rpc('conta_crm_departamento_bitrix', { p_cuenta: cuenta, p_bitrix: bitrixId, p_departamento: departamento })
}

export function empezarDepartamentos(cuenta: string, desde: 'sector' | 'bitrix'): Promise<{ creados: number; texto: string }> {
  return rpc('conta_crm_departamentos_empezar', { p_cuenta: cuenta, p_desde: desde })
}

// ── CRM17 · Roles ────────────────────────────────────────────────────────────────────────────────────────────────

export function leerRoles(cuenta: string): Promise<RolDef[]> {
  return rpc<RolDef[]>('conta_crm_roles', { p_cuenta: cuenta }).then((r) => r ?? [])
}

/** Crear un rol propio (clave null; datos.como = el rol del que parte) o cambiar uno. */
export function guardarRol(cuenta: string, clave: string | null, datos: DatosRol): Promise<{ clave: string; nueva: boolean; texto: string }> {
  return rpc('conta_crm_rol_guardar', { p_cuenta: cuenta, p_clave: clave, p_datos: datos })
}

/** Uno de serie vuelve a como viene; uno propio se quita y su gente pasa a pasarA. */
export function borrarRol(cuenta: string, clave: string, pasarA: string | null): Promise<{ personas: number; texto: string }> {
  return rpc('conta_crm_rol_borrar', { p_cuenta: cuenta, p_clave: clave, p_pasar_a: pasarA })
}

/** El rol de cada persona con usuario (el puesto, o el que le toca sin ninguno). */
export function leerRolPersonas(cuenta: string): Promise<{ user_id: string; clave: string; puesto: boolean }[]> {
  return rpc<{ user_id: string; clave: string; puesto: boolean }[]>('conta_crm_rol_personas', { p_cuenta: cuenta }).then((r) => r ?? [])
}

// ── CRM18 · Colas y reparto ──────────────────────────────────────────────────────────────────────────────────────

export function leerColas(cuenta: string): Promise<Colas> {
  return rpc<Colas>('conta_crm_colas', { p_cuenta: cuenta })
}

/** Crear (id null) o cambiar una cola. Contesta en palabras lo guardado. */
export function guardarCola(cuenta: string, id: string | null, datos: DatosCola): Promise<{ id: string; nueva: boolean; texto: string }> {
  return rpc('conta_crm_cola_guardar', { p_cuenta: cuenta, p_cola: id, p_datos: datos })
}

/** Quitar una cola; devuelve la copia para deshacerlo (con guardarCola(cuenta, null, copia)). */
export function borrarCola(cuenta: string, id: string): Promise<{ copia: DatosCola; texto: string }> {
  return rpc('conta_crm_cola_borrar', { p_cuenta: cuenta, p_cola: id })
}

export function pausarEnCola(cola: string, userId: string, pausa: boolean): Promise<{ texto: string }> {
  return rpc('conta_crm_cola_pausa', { p_cola: cola, p_user: userId, p_pausa: pausa })
}

// ── CRM19 · Horarios y ausencias ─────────────────────────────────────────────────────────────────────────────────

export function leerHorarios(cuenta: string): Promise<Horarios> {
  return rpc<Horarios>('conta_crm_horarios', { p_cuenta: cuenta })
}

/** El horario del despacho (userId null) o el propio de una persona; tramos vacíos = sin horario (o el del despacho). */
export function guardarHorario(cuenta: string, userId: string | null, tramos: Tramo[], zona?: string | null): Promise<{ texto: string; antes: Tramo[]; zona_antes: string | null }> {
  return rpc('conta_crm_horario_guardar', { p_cuenta: cuenta, p_user: userId, p_tramos: tramos, p_zona: zona ?? null })
}

/** Crear (id null) o cambiar una ausencia. Contesta qué pasa con ella (colas, suplente) y lo de antes para deshacer. */
export function guardarAusencia(cuenta: string, id: string | null, datos: DatosAusencia): Promise<{ id: string; nueva: boolean; texto: string; antes: DatosAusencia | null }> {
  return rpc('conta_crm_ausencia_guardar', { p_cuenta: cuenta, p_id: id, p_datos: datos })
}

export function quitarAusencia(cuenta: string, id: string): Promise<{ id: string; texto: string }> {
  return rpc('conta_crm_ausencia_quitar', { p_cuenta: cuenta, p_id: id })
}

export function volverAusencia(cuenta: string, id: string): Promise<{ id: string; texto: string }> {
  return rpc('conta_crm_ausencia_volver', { p_cuenta: cuenta, p_id: id })
}

// CRMORG3 · El organigrama (20261219T1930): leerlo entero, la ficha de una persona, ponerla en un área y el área de un
// equipo. La base comprueba quién puede (administrador, o jefe del área para la capacidad y el papel de su gente).
export async function leerOrganigrama(cuenta: string): Promise<Organigrama> {
  return rpc<Organigrama>('conta_crm_organigrama', { p_cuenta: cuenta })
}

export async function leerFichaPersona(cuenta: string, persona: string): Promise<FichaPersona> {
  return rpc<FichaPersona>('conta_crm_organigrama_persona', { p_cuenta: cuenta, p_persona: persona })
}

export interface CambioArea { persona: string; area: Area; antes: { papel: Papel; capacidad: number | null } | null; despues: { papel: Papel; capacidad: number | null } | null }

export async function guardarPersonaArea(cuenta: string, persona: string, area: Area, datos: { papel?: Papel; capacidad?: number | null } | { quitar: true }): Promise<CambioArea> {
  return rpc<CambioArea>('conta_crm_persona_area_guardar', { p_cuenta: cuenta, p_persona: persona, p_area: area, p_datos: datos })
}

export async function ponerAreaDeEquipo(cuenta: string, equipo: string, area: Area | null): Promise<{ id: string; nombre: string; antes: Area | null; despues: Area | null }> {
  return rpc('conta_crm_departamento_area', { p_cuenta: cuenta, p_departamento: equipo, p_area: area })
}

// ── CRMORG5 · Montar el organigrama (20261219T2130) ──────────────────────────────────────────────────────────────

export function leerMontar(cuenta: string): Promise<DatosMontar> {
  return rpc<DatosMontar>('conta_crm_montar_datos', { p_cuenta: cuenta })
}

export function montarOrganigrama(cuenta: string, plan: Plan): Promise<ResultadoMontar> {
  return rpc<ResultadoMontar>('conta_crm_montar', { p_cuenta: cuenta, p_plan: plan })
}

export function deshacerMontaje(cuenta: string, montaje: string): Promise<{ id: string; frase: string }> {
  return rpc('conta_crm_montar_deshacer', { p_cuenta: cuenta, p_montaje: montaje })
}

/** CRMORG5 B · Une una ficha suelta (sin usuario de Sumied) con la persona que es (20261219T2230). */
export function unirFicha(cuenta: string, persona: string, a: string): Promise<{ frase: string }> {
  return rpc('conta_crm_persona_unir', { p_cuenta: cuenta, p_de: persona, p_a: a })
}

/** CRMORG5 B · Deshace una fusión de fichas: devuelve a la ficha lo que pasó a la otra y la reactiva (20261219T2232). */
export function separarFicha(cuenta: string, persona: string): Promise<{ frase: string }> {
  return rpc('conta_crm_persona_separar', { p_cuenta: cuenta, p_persona: persona })
}

// ── CAR2 · Carteras (20261224T0301) ──────────────────────────────────────────────────────────────────────────────

export function leerCarteras(cuenta: string): Promise<Carteras> {
  return rpc<Carteras>('conta_crm_carteras', { p_cuenta: cuenta })
}

/** Los clientes de una cartera o, sin cartera (null), los activos sin cartera en esa área con la sugerida. */
export function leerClientesCartera(cuenta: string, cartera: string | null, area: AreaCartera | null): Promise<ClienteCartera[]> {
  return rpc<ClienteCartera[]>('conta_crm_cartera_clientes', { p_cuenta: cuenta, p_cartera: cartera, p_area: area }).then((r) => r ?? [])
}

/** Lo puesto a mano en esos clientes (lo que una cartera respeta). Por tandas, para no pasar de la dirección ni de 1.000 filas. */
export async function leerAMano(cuenta: string, parties: string[], areas: string[]): Promise<AMano[]> {
  const todo: AMano[] = []
  for (let i = 0; i < parties.length; i += 100) {
    const r = await tabla('conta_crm_cliente_responsable').select('party_id, area, persona_id, user_id, estado, aceptada_at')
      .eq('account_id', cuenta).eq('origen', 'sumied').is('cartera_id', null).in('estado', ['vigente', 'propuesta'])
      .in('area', areas).in('party_id', parties.slice(i, i + 100))
    if (r.error) throw new Error(r.error.message)
    for (const f of (r.data ?? []) as (AMano & { estado: string; aceptada_at: string | null })[]) {
      if (f.estado === 'vigente' || f.aceptada_at) todo.push(f)
    }
  }
  return todo
}

/** En qué cartera está un cliente, por área (para su ficha). */
export async function leerCarterasDeCliente(cuenta: string, partyId: string): Promise<{ area: AreaCartera; id: string; nombre: string }[]> {
  const m = await tabla('conta_crm_cartera_cliente').select('area, cartera_id').eq('account_id', cuenta).eq('party_id', partyId)
  if (m.error) throw new Error(m.error.message)
  const filas = (m.data ?? []) as { area: AreaCartera; cartera_id: string }[]
  if (!filas.length) return []
  const c = await tabla('conta_crm_cartera').select('id, nombre').eq('account_id', cuenta).in('id', filas.map((f) => f.cartera_id))
  if (c.error) throw new Error(c.error.message)
  const nombres = new Map(((c.data ?? []) as { id: string; nombre: string }[]).map((x) => [x.id, x.nombre]))
  return filas.map((f) => ({ area: f.area, id: f.cartera_id, nombre: nombres.get(f.cartera_id) ?? '' })).filter((x) => x.nombre)
}

export interface CambioCartera { cambio: string | null; frase: string; id?: string; clientes?: number }

export function guardarCartera(cuenta: string, id: string | null, datos: { nombre?: string; area?: AreaCartera; lleva_general?: boolean }): Promise<CambioCartera> {
  return rpc<CambioCartera>('conta_crm_cartera_guardar', { p_cuenta: cuenta, p_cartera: id, p_datos: datos })
}

export function ponerTitular(cuenta: string, cartera: string, persona: string | null, excepciones: boolean, avisar: boolean): Promise<CambioCartera> {
  return rpc<CambioCartera>('conta_crm_cartera_titular', { p_cuenta: cuenta, p_cartera: cartera, p_persona: persona, p_excepciones: excepciones, p_avisar: avisar })
}

/** Poner o mover clientes; con cartera null, sacarlos de la de su área. Sin avisar a nadie. */
export function moverClientes(cuenta: string, parties: string[], area: AreaCartera, cartera: string | null): Promise<CambioCartera> {
  return rpc<CambioCartera>('conta_crm_cartera_mover', { p_cuenta: cuenta, p_parties: parties, p_area: area, p_cartera: cartera, p_avisar: false })
}

export function borrarCartera(cuenta: string, cartera: string): Promise<CambioCartera> {
  return rpc<CambioCartera>('conta_crm_cartera_borrar', { p_cuenta: cuenta, p_cartera: cartera })
}

export function deshacerCartera(cuenta: string, cambio: string): Promise<CambioCartera> {
  return rpc<CambioCartera>('conta_crm_cartera_deshacer', { p_cuenta: cuenta, p_cambio: cambio })
}

export function guardarAjusteCarteras(cuenta: string, datos: { sociedades_a: string; resto_a: RestoA }): Promise<CambioCartera> {
  return rpc<CambioCartera>('conta_crm_cartera_ajuste_guardar', { p_cuenta: cuenta, p_datos: datos })
}
