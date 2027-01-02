/// <reference lib="dom" />
// tests/e2e/conta/a1envios/recorrido.ts
//
// A1 · La base de mentira de «Control de envíos» y los dos recorridos. Las cuentas de prueba de staging no son de un despacho, y la base les niega
// Laboral (bien hecho): lo que contestan lab_envio* se imita aquí, con sus mismas reglas. La función del servidor no se imita: se pasa por su código de
// verdad (_shared/laboralEnvio/enviar.ts), con su doble. Las reglas de la base las prueba supabase/staging/sql/20270102_16slzu_lab_envio_prueba.sql.

import { expect, type Page, type Route } from '@playwright/test'
import { consultar, enviar, type ConRpc } from '../../../../supabase/functions/_shared/laboralEnvio/enviar'

interface Fila { id: string; company_id: string; tramite: string; escenario: string; estado: string; intento: number; referencia: string | null; texto: string; cambiado_en: string; pasos: { en: string; estado: string; texto: string; quien: string }[] }
const TRAMITES = [{ codigo: 'cambio_cno', nombre: 'Código de ocupación (CNO)', organismo: 'Seguridad Social' }]
const CONTENIDO = { Trabajador: 'Persona Inventada', Dato: 'Es una prueba: no sale de Sumied' }
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }

export async function baseDeMentira(page: Page) {
  const filas = new Map<string, Fila>()
  let reloj = Date.parse('2027-01-02T10:00:00Z')
  const mover = (f: Fila, estado: string, texto: string) => {
    const en = new Date(reloj += 1000).toISOString()
    Object.assign(f, { estado, texto, cambiado_en: en }); f.pasos.push({ en, estado, texto, quien: 'Persona Inventada' })
  }
  const falla = (m: string): never => { throw new Error(m) }
  const coger = (id: unknown, ...estados: string[]) => {
    const f = filas.get(String(id)) ?? falla('NO_AUTORIZADO')
    return estados.length && !estados.includes(f.estado) ? falla('ENVIO_CAMBIADO') : f
  }
  const RPC: Record<string, (a: Record<string, unknown>) => unknown> = {
    lab_envios: (a) => ({
      hoy: '2027-01-02', puede: true, tramites: TRAMITES,
      filas: a.p_pruebas ? [...filas.values()].map((f) => ({
        id: f.id, company_id: f.company_id, tramite: f.tramite, estado: f.estado, texto: f.texto, referencia: f.referencia, cambiado_en: f.cambiado_en, tramite_nombre: TRAMITES[0].nombre, organismo: TRAMITES[0].organismo, titulo: 'Persona Inventada', persona: null, empresa: 'Bar Inventado, S.L.', plazo: null, saliendo: false, abierta: true,
      })) : [],
    }),
    lab_envio_ver: (a) => ({ id: a.p_id, contenido: CONTENIDO, huella: 'huella', pruebas: true, pasos: [...coger(a.p_id).pasos] }),
    lab_envio_probar: (a) => {
      const id = `a1a1a1a1-0000-4000-8000-${String(filas.size + 1).padStart(12, '0')}`
      const f: Fila = { id, company_id: String(a.p_company), tramite: String(a.p_tramite), escenario: String(a.p_escenario), estado: '', intento: 0, referencia: null, texto: '', cambiado_en: '', pasos: [] }
      mover(f, 'preparado', 'Preparado.'); filas.set(id, f)
      return { ok: true, id }
    },
    lab_envio_confirmar: (a) => { const f = coger(a.p_id, 'preparado'); if (a.p_huella !== 'huella') falla('ENVIO_CAMBIADO'); mover(f, 'confirmado', 'Confirmado para enviar.'); return { ok: true } },
    lab_envio_anular: (a) => { const f = coger(a.p_id, 'preparado', 'confirmado'); mover(f, 'anulado', `Anulado. ${String(a.p_motivo)}`); return { ok: true } },
    lab_envio_aclarar: (a) => {
      const f = coger(a.p_id, 'no_se_sabe')
      mover(f, a.p_consta ? 'enviado' : 'preparado', `Comprobado: ${a.p_consta ? '' : 'no '}consta en el organismo. ${String(a.p_nota)}`)
      return { ok: true }
    },
    lab_envio_puedo: (a) => { const f = coger(a.p_id); return { cuenta: 'c', tramite: f.tramite, pruebas: true, escenario: f.escenario, estado: f.estado, intento: f.intento, referencia: f.referencia } },
    lab_envio_salir: (a) => {
      const f = coger(a.p_id, 'confirmado'); f.intento++; f.referencia = null; mover(f, 'no_se_sabe', 'Sale hacia el organismo.')
      return { tramite: f.tramite, pruebas: true, escenario: f.escenario, intento: f.intento, contenido: CONTENIDO, referencia: null }
    },
    lab_envio_volver: (a) => {
      const f = coger(a.p_id, 'no_se_sabe', 'enviado'), r = String(a.p_resultado)
      if (a.p_intento !== f.intento) falla('ENVIO_CAMBIADO')
      f.referencia = (a.p_referencia as string | null) ?? f.referencia
      mover(f, r === 'no_salio' ? 'confirmado' : ['enviado', 'aceptado', 'rechazado'].includes(r) ? r : f.estado, String(a.p_texto))
      return { estado: f.estado }
    },
  }
  const llamar = (f: string, a: Record<string, unknown>) => {
    try { return { data: RPC[f](a), error: null } } catch (x) { return { data: null, error: { message: (x as Error).message } } }
  }
  const json = (r: Route, status: number, cuerpo: unknown) => r.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(cuerpo) })
  await page.route(/\/rest\/v1\/rpc\/lab_envio/, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS })
    const s = llamar(new URL(r.request().url()).pathname.split('/').pop()!, r.request().postDataJSON() as Record<string, unknown>)
    return s.error ? json(r, 400, { code: 'P0001', ...s.error }) : json(r, 200, s.data)
  })
  await page.route(/\/functions\/v1\/conta-laboral-envio/, async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS })
    const c = r.request().postDataJSON() as { accion: string; envio: string }
    const rpc: ConRpc = { rpc: async (f, a) => llamar(f, a ?? {}) }
    const { http, ...salida } = await (c.accion === 'enviar' ? enviar : consultar)({ persona: rpc, servidor: rpc, usuario: 'u', puedeSalir: async () => false }, c.envio)
    return json(r, http, salida)
  })
}

const de = (page: Page, clave: string) => page.locator(`[data-prueba="${clave}"]`)
const esta = (page: Page, estado: string) => expect(de(page, 'env-panel')).toHaveAttribute('data-estado', estado, { timeout: 30_000 })

/** Por su menú: Laboral › Seguros sociales › Control de envíos. */
export async function abrirEnvios(page: Page, movil: boolean) {
  await expect(de(page, 'marco-menu')).toBeAttached({ timeout: 40_000 })
  if (movil) await de(page, 'menu-cajon').click()
  await de(page, 'menu-personal').click()
  await de(page, 'menu-panel-personal').getByRole('button', { name: 'Seguros sociales', exact: true }).click()
  await de(page, 'menu-ir-laboralEnvios').click()
  await expect(page).toHaveURL(/\/conta\/laboral\/envios/, { timeout: 30_000 })
  await expect(de(page, 'laboral-envios').locator('h1')).toContainText('Control de envíos', { timeout: 30_000 })
  await expect(de(page, 'env-vacia')).toContainText('Los envíos de verdad están cerrados', { timeout: 30_000 })
}
async function preparar(page: Page, escenario: string) {
  await de(page, 'env-probar').click()
  await de(page, 'env-probar-escenario').selectOption(escenario)
  await de(page, 'env-probar-crear').click()
  await esta(page, 'preparado')
}
async function mandar(page: Page, queda: string) {
  await de(page, 'env-confirmar').click()
  await esta(page, 'confirmado')
  await de(page, 'env-enviar').click()
  await esta(page, queda)
}

export async function loQueNoSeSabe(page: Page) {
  await preparar(page, 'sin_respuesta')
  await mandar(page, 'no_se_sabe')
  await expect(de(page, 'env-enviar')).toHaveCount(0)
  await de(page, 'env-consultar').click()
  await expect(de(page, 'env-aviso')).toContainText('no lo tiene', { timeout: 30_000 })
  await esta(page, 'no_se_sabe')
  await de(page, 'env-no-consta').click()
  await expect(de(page, 'env-nota-guardar')).toBeDisabled()
  await de(page, 'env-nota').fill('Mirado en su web')
  await de(page, 'env-nota-guardar').click()
  await esta(page, 'preparado')
  await mandar(page, 'aceptado')
  await expect(de(page, 'env-pasos')).toContainText('no consta en el organismo. Mirado en su web')
}

export async function loQueTarda(page: Page) {
  await preparar(page, 'tarda')
  await mandar(page, 'enviado')
  await de(page, 'env-consultar').click()
  await esta(page, 'aceptado')
  await page.keyboard.press('Escape')
  await preparar(page, 'aceptado')
  await de(page, 'env-anular').click()
  await de(page, 'env-nota').fill('Era para probar')
  await de(page, 'env-nota-guardar').click()
  await esta(page, 'anulado')
  await page.keyboard.press('Escape')
  await expect(page.locator('.s-frase-pagina')).toContainText('2 envíos de prueba')
}
