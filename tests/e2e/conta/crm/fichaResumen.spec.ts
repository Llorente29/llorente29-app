// tests/e2e/conta/crm/fichaResumen.spec.ts
//
// FD17 · «✦ Resumen» de la ficha del cliente contra staging, como la cuenta A, en ordenador (el móvil solo corre lo de tests/e2e/movil.txt). En el cliente fijo de la
// semilla C03 (Catering Eventos Norte; datos inventados, T11), con una nota inventada que se borra al acabar.
// LA LLAMADA A LA IA SE SIMULA: la función conta-crm-ficha-resumen no está desplegada en staging hasta fusionar, y una e2e no
// debe gastar en Anthropic. El doble hace lo mismo que la función menos la IA: lee el material DE VERDAD
// (conta_crm_ficha_resumen_material, con la sesión), pasa la respuesta «del modelo» por la misma guarda (limpiarResultado:
// una frase con fuente real se queda, una sin fuente y otra con una cifra inventada se tiran), tapa el material y lo GUARDA de
// verdad (conta_crm_ficha_resumen_guardar). Lo que se prueba de punta a punta: abrir la ficha no resume (por coste), «Resumir»
// confirma con contenido (regla 8), cada frase lleva su fuente y la fuente lleva a su sección, al cambiar la ficha sale
// «Resumen de… · Rehacer», y un fallo de la función se ve en pantalla.
// Capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo, type Sesion } from '../sesion'
import { limpiarResultado, materialTapado, type MaterialFicha } from '../../../../supabase/functions/_shared/crm/resumenFicha'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')
const NOTA = 'Pide cita para revisar el trimestre (nota inventada FD17)'

async function rpc<T = unknown>(s: Sesion, nombre: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const texto = await r.text()
  if (!r.ok) throw new Error(`${nombre}: ${r.status} ${texto}`)
  return (texto ? JSON.parse(texto) : null) as T
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (r: Route, cuerpo: unknown, status = 200) => r.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(cuerpo) })

test('Resumen IA de la ficha: a petición, con fuentes, guardado y «Rehacer» cuando la ficha cambia', async ({ page }, info) => {
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const notas: string[] = []
  let llamadas = 0
  let fallar = false
  try {
    notas.push(await rpc<string>(s, 'conta_crm_cliente_nota_guardar', { p_cuenta: CUENTA_A.id, p_party: CLIENTE, p_id: null, p_tipo: 'nota', p_texto: NOTA, p_fijada: null }))

    // El doble de la función: todo de verdad menos la IA.
    await page.route('**/functions/v1/conta-crm-ficha-resumen', async (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS, body: 'ok' })
      llamadas++
      const b = JSON.parse(r.request().postData() ?? '{}') as { cuenta: string; cliente: string }
      expect(b).toEqual({ cuenta: CUENTA_A.id, cliente: CLIENTE })
      if (fallar) return json(r, { ok: false, texto: 'El resumen con IA no está configurado en este entorno (falta la clave de Anthropic).' }, 503)
      const m = await rpc<{ material: MaterialFicha; huella: string }>(s, 'conta_crm_ficha_resumen_material', { p_cuenta: b.cuenta, p_party: b.cliente })
      const nota = m.material.filas.find((f) => f.seccion === 'actividad' && f.valor === NOTA)
      expect(nota, 'la nota inventada está en el material').toBeTruthy()
      // Lo que «contesta el modelo»: una frase buena, una sin fuente y otra con una cifra que no está en la ficha.
      const resultado = limpiarResultado({ frases: [
        { texto: 'Hay una nota reciente: pide cita para revisar el trimestre.', fuentes: [nota!.id] },
        { texto: 'Es un cliente muy rentable.', fuentes: [] },
        { texto: 'Debe 4.321 € desde hace meses.', fuentes: [nota!.id] },
      ] }, m.material)
      const guardado = materialTapado(m.material)
      const id = await rpc<string>(s, 'conta_crm_ficha_resumen_guardar', {
        p_cuenta: b.cuenta, p_party: b.cliente, p_resultado: resultado, p_huella: m.huella, p_material: guardado,
        p_modelo: 'doble-e2e', p_tokens_entrada: null, p_tokens_salida: null, p_tokens_cache: null,
      })
      return json(r, { ok: true, id, resultado, huella: m.huella, material: guardado, creado_at: new Date().toISOString(), coste: 0 })
    })

    // Abrir la ficha NO resume (por coste): sale el botón.
    await page.goto(`/conta/crm/clientes/${CLIENTE}`)
    // Ficha v4: el Resumen va plegado en una línea en la columna derecha; se abre al pulsarlo.
    await page.getByLabel('Siguiente paso, resumen y contratado').getByRole('button', { name: /^Resumen/ }).click({ timeout: 45_000 })
    const caja = page.getByRole('region', { name: 'Resumen del cliente' })
    await expect(caja).toBeVisible({ timeout: 45_000 })
    await expect(caja.getByRole('button', { name: /^(Resumir|Rehacer)$/ }).first()).toBeVisible({ timeout: 30_000 })
    expect(llamadas).toBe(0)

    // «Resumir» (o «Rehacer», si de otra vuelta quedó uno): confirma con contenido (regla 8).
    await caja.getByRole('button', { name: /^(Resumir|Rehacer)$/ }).first().click()
    await expect(caja.getByRole('status').filter({ hasText: 'Resumen hecho con' }))
      .toContainText(/Resumen hecho con \d+ datos de la ficha · 1 frase, cada una con su fuente · 2 descartadas por no salir de la ficha\./, { timeout: 30_000 })
    expect(llamadas).toBe(1)
    await expect(caja).toContainText('Hay una nota reciente: pide cita para revisar el trimestre.')
    await expect(caja).not.toContainText('muy rentable')
    await expect(caja).not.toContainText('4.321')
    await expect(caja).toContainText(/Hecho con \d+ datos de la ficha · hace un momento/)
    await page.screenshot({ path: `docs/conta/capturas/crm/fd17-resumen-${info.project.name}.png` })

    // La fuente lleva a su sección.
    await caja.getByRole('button', { name: /^Actividad · Nota del/ }).click()
    await expect(page).toHaveURL(/[?&]s=actividad/)

    // Guardado: al recargar sigue ahí, al día, sin volver a llamar.
    await page.reload()
    await page.getByLabel('Siguiente paso, resumen y contratado').getByRole('button', { name: /^Resumen/ }).click({ timeout: 45_000 })
    await expect(caja).toContainText('Hay una nota reciente', { timeout: 45_000 })
    await expect(caja).not.toContainText('la ficha ha cambiado')
    expect(llamadas).toBe(1)

    // La ficha cambia (otra nota): «Resumen de hace X · la ficha ha cambiado · Rehacer».
    notas.push(await rpc<string>(s, 'conta_crm_cliente_nota_guardar', { p_cuenta: CUENTA_A.id, p_party: CLIENTE, p_id: null, p_tipo: 'nota', p_texto: 'Otra nota inventada FD17', p_fijada: null }))
    await page.reload()
    await page.getByLabel('Siguiente paso, resumen y contratado').getByRole('button', { name: /^Resumen/ }).click({ timeout: 45_000 })
    const viejo = caja.getByRole('status').filter({ hasText: 'la ficha ha cambiado desde entonces' })
    await expect(viejo).toContainText(/Resumen de hace (un momento|\d+ min)/, { timeout: 45_000 })
    await caja.scrollIntoViewIfNeeded()
    await caja.screenshot({ path: `docs/conta/capturas/crm/fd17-rehacer-${info.project.name}.png` })

    // Si la función falla, se dice en pantalla y no se pierde el resumen que había.
    fallar = true
    await viejo.getByRole('button', { name: 'Rehacer' }).click()
    await expect(caja.getByRole('alert')).toContainText('No se ha hecho el resumen: El resumen con IA no está configurado en este entorno', { timeout: 30_000 })
    await expect(caja).toContainText('Hay una nota reciente')

    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (desborda) test.info().annotations.push({ type: 'aviso', description: 'La ficha se sale en horizontal a este ancho (§5, móvil).' })
  } finally {
    for (const id of notas) await rpc(s, 'conta_crm_cliente_nota_borrar', { p_cuenta: CUENTA_A.id, p_id: id }).catch(() => undefined)
  }
  expect(errores).toEqual([])
})
