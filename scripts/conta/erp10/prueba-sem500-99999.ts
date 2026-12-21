// scripts/conta/erp10/prueba-sem500-99999.ts
//
// SEM (21/12) · ¿En qué lectura da ERP10 el error 500 del semáforo? SOLO LECTURA. Por cada código de LEER_EMPRESA (varios,
// separados por coma) pide, como la edge conta-erp10-semaforo, los parámetros, las actividades y los cuatro libros y dice
// el estado de cada petición. Del cuerpo de un error NO sale texto (el repositorio es público): solo qué palabras lleva.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=1,88 npx tsx scripts/conta/erp10/prueba-sem500-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { rutaDelEjercicio } from '../../../supabase/functions/_shared/erp10EstimacionTraer.ts'

const sal = (clave: string, valor: number) => console.log(`@@ ${clave} ${Math.trunc(valor)}`)
const codigos = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x)).slice(0, 12)
if (!codigos.length) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

const PALABRAS = ['contabilidad', 'empresa', 'ejercicio', 'comprobar', 'existe', 'container', 'estimacion', 'plan', 'permiso', 'licencia', 'reference', 'referencia', 'null', 'sequence', 'column', 'convert', 'timeout', 'database', 'login', 'activ', 'parametro', 'tiene', 'error', 'obtener', 'cliente', 'periodo', 'año', 'ano', 'dato', 'tabla', 'encontr', 'bloque', 'baja']
const clases = (p: string, txt: string) => {
  const t = txt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  sal(`${p}.largo`, txt.length)
  for (const w of PALABRAS) if (t.includes(w)) sal(`${p}.dice.${w}`.slice(0, 48), 1)
}
const ej = 2026
const RUTAS: [string, string][] = [
  ['par', '/api/parametros'],
  ['act', '/api/actividades?$orderby=Codigo&$top=1'],
  ...([ej, ej - 1].flatMap((e) => ([['emi', '/api/facturasestimaciones/emitidas'], ['rec', '/api/facturasestimaciones/recibidas'], ['oin', '/api/otros/ingresos'], ['oga', '/api/otros/gastos']] as const)
    .map(([n, r]) => [`${n}${e}`, `${rutaDelEjercicio(r, e, true)}&$top=1`] as [string, string]))),
]

for (const cod of codigos) {
  console.log(`@@ # c${cod}`)
  const l = new ClienteErp10({
    base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd,
    claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
    lista: [], codEmpresa: cod, alta: true, almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, pausaMs: 100,
  })
  // El cuerpo del 500 de /api/parametros (el cliente lo resume): se pide a mano y solo salen sus palabras.
  try {
    const t = await l.entrar()
    const r = await fetch('https://apicon.diezsoftware.com/api/parametros', { headers: { authorization: `Bearer ${t.token}`, accept: 'application/json' } })
    sal(`c${cod}.crudo.estado`, r.status)
    if (r.status !== 200) clases(`c${cod}.crudo`, await r.text())
  } catch (err) { sal(`c${cod}.entrar.excepcion`, Number((err as { status?: number }).status ?? 0)) }
  for (const [n, ruta] of RUTAS) {
    const p = `c${cod}.${n}`
    try {
      const r = await l.get<unknown>(ruta)
      sal(`${p}.estado`, r.status)
      if (r.status !== 200) clases(p, r.txt)
      else if (n === 'par') {
        const x = (Array.isArray(r.json) ? r.json[0] : r.json) as Record<string, unknown> | null
        sal(`${p}.tipocontabilidad`, Number(x?.TipoContabilidad ?? -1))
      }
    } catch (err) {
      const e = err as { status?: number; message?: string }
      sal(`${p}.excepcion`, Number(e.status ?? 0))
      clases(p, String(e.message ?? ''))
      if (n === 'par') break
    }
  }
}
