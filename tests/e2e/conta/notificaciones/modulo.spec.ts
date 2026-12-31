// tests/e2e/conta/notificaciones/modulo.spec.ts
//
// NOT5 · El módulo de Notificaciones, contra staging, como la cuenta A, en ordenador y en móvil: «Mi trabajo» enseña primero la que corre más prisa
// y qué toca, uno se queda una que no lleva nadie, y de ahí se va a las cartas por semanas y por persona, y a los demás apartados. El buzón va
// sembrado; no se escribe nada en la base ni se envía nada. Todo inventado (T11).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const id = (n: number) => `c0100000-0000-4000-8000-0000000c5d0${n}`
const dentro = (dias: number) => new Date(Date.now() + dias * 86_400_000)
const dia = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })

test('Mi trabajo, las cartas por semanas y por persona, y los apartados', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = [], asignadas: unknown[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const yo = (JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { sub: string }).sub
  const foto = (n: string) => page.screenshot({ path: `docs/conta/capturas/notificaciones/not5-${n}-${info.project.name}.png`, fullPage: true })
  const fila = (n: number, cliente: string | null, asunto: string, mas: Record<string, unknown>) => ({
    id: id(n), party_id: cliente ? enCarril('c0300000-0000-4000-8000-000000000011') : null, cliente, nif: cliente ? 'B00000000' : null, notificado: cliente ? null : 'PERSONA INVENTADA EJEMPLO',
    organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto, detalle: null, referencia: null, puesta_at: dentro(-4).toISOString(), abrir_hasta: dentro(6).toISOString(), estado: 'abierta',
    estado_origen: null, abierta_at: dentro(-3).toISOString(), abierta_por: null, plazo_hasta: null, contestada_at: null, responsable_id: null as string | null, responsable: null as string | null, tarea_id: null, origen: 'manual',
    creado_at: dentro(-0.5).toISOString(), documentos: 0, propuesta: null, ...mas })
  const filas = [
    fila(1, 'Panadería Supuesta SL', 'Embargo de un sueldo inventado', { tipo: 'embargo', plazo_hasta: dia(dentro(1)), responsable_id: yo, responsable: 'Eva Inventada' }),
    fila(2, 'Taller Inventado SL', 'Requerimiento del IVA inventado', { plazo_hasta: dia(dentro(9)), responsable_id: yo, responsable: 'Eva Inventada' }),
    fila(4, 'Hostal Inventado SL', 'Requerimiento de quien está de vacaciones', { plazo_hasta: dia(dentro(12)), responsable_id: id(8), responsable: 'Luis Inventado' }),
    fila(3, null, 'Requerimiento sin cliente', { estado: 'por_revisar', abierta_at: null, propuesta: { plazo: '10 días hábiles' } })]
  await page.route('**/rest/v1/rpc/conta_cyn_buzon*', (r) => r.fulfill({ json: { anteriores: 0, filas } }))
  await page.route('**/rest/v1/rpc/conta_crm_canal_personas*', (r) => r.fulfill({ json: [{ user_id: yo, nombre: 'Eva Inventada', correo: 'eva@ejemplo.test' }, { user_id: id(8), nombre: 'Luis Inventado', correo: 'luis@ejemplo.test' }] }))
  // AUS1 · Luis está de vacaciones y le cubre quien mira.
  await page.route('**/rest/v1/rpc/conta_crm_horarios*', (r) => r.fulfill({ json: { puede_cambiar: true, yo, zona: 'Europe/Madrid', hoy: dia(new Date()), despacho: [], propios: {}, ausencias: [],
    fuera: [{ user_id: id(8), motivo: 'ausencia', tipo: 'vacaciones', texto: 'De vacaciones hasta el 08/01', hasta: dia(dentro(8)), suplente: yo, cubre: yo, ausencia_id: id(7) }] } }))
  await page.route('**/rest/v1/rpc/conta_cyn_asignar', (r) => { asignadas.push(r.request().postDataJSON()); Object.assign(filas[3], { responsable_id: yo, responsable: 'Eva Inventada' }); return r.fulfill({ json: 'La lleva Eva Inventada.' }) })
  await page.route('**/rest/v1/rpc/conta_cyn_respuesta_ver', (r) => r.fulfill({ json: { lectura: null, respuesta: null, expediente: { empresa: null } } }))
  await page.route('**/rest/v1/rpc/conta_cyn_comprobar', (r) => r.fulfill({ json: { hoy: dia(new Date()), corregido: null, corregido_at: null, corregido_por: null, empresa: { id: id(9), nombre: 'Panadería Supuesta SL' }, declaraciones: [], proveedores: [], facturas: [],
    lectura: { estado: 'lista', datos: { embargo: { deudor: 'Persona Inventada', deudor_nif: '00000000T', que: 'sueldo', importe: 3204.75 } } },
    trabajador: { nombre: 'Persona Inventada', baja: null, nomina: { anio: 2026, mes: 11, origen: 'sumied', liquido: 2780, provisional: false } }, smi: { valor: 1221, norma: 'Real Decreto 126/2026', enlace: null, anio: 2026 } } }))

  await page.goto('/conta/despacho/notificaciones')
  await expect(page.getByRole('heading', { name: 'Hay una carta que no puede esperar' })).toBeVisible({ timeout: 45_000 })
  const primera = page.getByRole('region', { name: 'Lo primero' })
  await expect(primera.getByRole('heading', { name: 'Embargo de un sueldo inventado' })).toBeVisible()
  await expect(primera.getByText('535,30 €')).toBeVisible()
  await expect(primera.getByText('Revisar cuánto hay que retener y contestarla')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Después' }).getByText('Taller Inventado SL')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Después' }).getByText('La lleva Luis Inventado. De vacaciones hasta el 08/01')).toBeVisible()
  await foto('mi-trabajo')
  await page.getByRole('region', { name: 'Sin nadie que las lleve' }).getByRole('button', { name: /^Me la quedo/ }).click()
  await expect(page.getByText('La lleva Eva Inventada.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Sin nadie que las lleve' })).toHaveCount(0)
  expect(asignadas).toEqual([{ p_notificacion: id(3), p_party: null, p_responsable: yo }])

  const apartados = page.getByRole('navigation', { name: 'Apartados de Notificaciones' })
  await apartados.getByRole('link', { name: 'Cartas' }).click()
  await expect(page.getByRole('heading', { name: 'Todas las cartas' })).toBeVisible()
  const como = page.getByRole('group', { name: 'Cómo verlas' })
  await como.getByRole('button', { name: 'Semanas' }).click()
  await expect(page.getByRole('region', { name: 'Sin fecha o ya pasadas' }).getByText('Requerimiento sin cliente')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Lo que vence en tres semanas' }).getByText('Taller Inventado SL')).toBeVisible()
  await foto('semanas')
  await como.getByRole('button', { name: 'Personas' }).click()
  await expect(page.getByRole('region', { name: 'Eva Inventada' }).getByText('3 cartas')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Luis Inventado' }).getByText('De vacaciones hasta el 08/01. Le cubre Eva Inventada.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Poner una ausencia' })).toHaveAttribute('href', /crm\/equipo\?pestana=horarios$/)
  await foto('personas')
  await page.getByRole('region', { name: 'Eva Inventada' }).getByRole('button', { name: /Taller Inventado SL/ }).click()
  await expect(page.getByRole('article', { name: 'Taller Inventado SL' })).toBeVisible()

  await page.goto('/conta/despacho/certificados')
  await expect(apartados.getByRole('link', { name: 'Accesos' })).toHaveAttribute('aria-current', 'page', { timeout: 45_000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  expect(errores).toEqual([])
})
