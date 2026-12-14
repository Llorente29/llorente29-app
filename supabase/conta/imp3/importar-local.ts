// supabase/conta/imp3/importar-local.ts
//
// IMP3 (14/12) · «Importación empresa» EN LOCAL, con la MISMA función que la de borde (_shared/erp10ImportarEmpresa.ts) y contra
// una base PostgreSQL (la del W09, scripts/staging/base-local.sh), nunca contra producción. Encadena las llamadas como la
// pantalla (alta → libros trozo a trozo → fin) y mide cada una: CPU (lo que corta la función: 2 s), tiempo y tamaño del estado.
// Regla 31: el fichero de verdad se pasa aquí, en el espacio de trabajo; ni el fichero ni sus datos van al repositorio (T11).
//
//   deno run -A --node-modules-dir=none supabase/conta/imp3/importar-local.ts <fichero.zip> --cuenta <uuid> --usuario <uuid>
//        [--despues-del-alta <fichero.sql>] [--parar-en <trozo>] [--reanudar <fichero.json>] [--filas <n>]
//
//   PGDATABASE, PGHOST… como psql (por defecto, staging_local). La sesión de quien importa se simula como PostgREST: rol
//   «authenticated», sus claims y el tope de 8 s de la base. --despues-del-alta: SQL que se pasa tras el alta (con :empresa
//   cambiado por la empresa), para preparar la base. --parar-en: simula que la función se cae en ese trozo y deja en
//   /tmp/imp3-reanudar.json lo que guarda la pantalla; --reanudar <ese fichero> sigue desde ahí.
//   IMP4 · --si: si la empresa ya está en el despacho (la importación pregunta), contesta «Sí, traer sus libros» (otra vez el
//   alta, con «existente»); sin --si, para en la pregunta y la enseña.

import pg from 'npm:pg@8.13.1'
import initSqlJs from 'npm:sql.js@1.10.3'
import { importador, type Base, type Estado, type Llamada, type Paso } from '../../functions/_shared/erp10ImportarEmpresa.ts'
import { abrirZip } from '../../functions/_shared/erp10AbrirZip.ts'

const args = [...Deno.args]
const opcion = (n: string) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v }
const cuenta = opcion('--cuenta') ?? ''
const usuario = opcion('--usuario') ?? ''
const despues = opcion('--despues-del-alta')
const pararEn = opcion('--parar-en')
const filas = opcion('--filas')
const reanudar = opcion('--reanudar')
const si = args.includes('--si'); if (si) args.splice(args.indexOf('--si'), 1)
const fichero = args[0]
if (!fichero || !cuenta || !usuario) { console.error('Uso: importar-local.ts <fichero.zip> --cuenta <uuid> --usuario <uuid>'); Deno.exit(2) }

const cli = new pg.Client({ database: Deno.env.get('PGDATABASE') ?? 'staging_local' })
await cli.connect()

async function llamar(fn: string, a: Record<string, unknown>, comoUsuario: boolean) {
  const nombres = Object.keys(a)
  const valores = nombres.map((k) => { const v = a[k]; return v == null ? null : typeof v === 'object' ? JSON.stringify(v) : String(v) })
  const sql = `select * from public.${fn}(${nombres.map((k, i) => `${k} => $${i + 1}`).join(', ')})`
  await cli.query('begin')
  try {
    if (comoUsuario) {
      await cli.query(`set local role authenticated`)
      await cli.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: usuario, role: 'authenticated' })])
      await cli.query(`set local statement_timeout = '8s'`)
    }
    const r = await cli.query(sql, valores)
    await cli.query('commit')
    if (r.fields.length === 1 && r.fields[0].name === fn) return r.rows[0]?.[fn] ?? null
    return r.rows
  } catch (e) { await cli.query('rollback'); throw new Error((e as Error).message, { cause: e }) }
}

const base: Base = {
  servicio: (fn, a) => llamar(fn, a, false),
  usuario: (fn, a) => llamar(fn, a, true),
  registroEs: async (reg, emp) => (await cli.query('select 1 from conta_erp10_empresa_importada where id = $1 and account_id = $2 and company_id = $3', [reg, cuenta, emp])).rowCount === 1,
  ponerRegimen: async (emp, regimen) => { await cli.query('update company_tax_profile set tax_regime = $1 where account_id = $2 and company_id = $3 and tax_regime is null', [regimen, cuenta, emp]) },
  documentosEnSumied: async (emp) => (await cli.query('select * from public.conta_importar_empresa_erp10_comprobar($1) order by tipo, ejercicio, actividad, numero', [emp])).rows,
  clavesAsientos: async (emp) => new Set((await cli.query(`select external_year || '/' || external_series || '/' || external_number k from journal_entry where account_id = $1 and company_id = $2 and external_program = 'diez'`, [cuenta, emp])).rows.map((r: { k: string }) => r.k)),
  avance: async (reg, av) => { await cli.query(`update conta_erp10_empresa_importada set resultado = jsonb_build_object('avance', $1::jsonb) where id = $2 and estado = 'importando'`, [JSON.stringify(av), reg]) },
  aMedias: async (codigo) => {
    const r = await cli.query(`select id, coalesce(resultado->'avance'->>'en', creado_en::text) ultimo from conta_erp10_empresa_importada where account_id = $1 and codigo = $2 and estado = 'importando' order by creado_en desc limit 1`, [cuenta, codigo])
    return r.rows[0] ? { registro_id: r.rows[0].id, ultimo: r.rows[0].ultimo } : null
  },
}

// El wasm de sql.js, el mismo que baja la función (en la caché de npm de Deno, o donde diga SQLJS_WASM).
const W = Deno.env.get('SQLJS_WASM') ?? `${Deno.env.get('HOME')}/.cache/deno/npm/registry.npmjs.org/sql.js/1.10.3/dist/sql-wasm.wasm`
let SQL: unknown = null
const sqlite = async () => (SQL ??= await initSqlJs({ wasmBinary: Deno.readFileSync(W) })) as { Database: new (b: Uint8Array) => unknown }
const imp = importador(base, { cuenta, usuarioId: usuario, quien: 'Prueba local IMP3', abrir: (b) => abrirZip(b, sqlite), ...(filas ? { filasPorTrozo: Number(filas) } : {}) })
const bytes = Deno.readFileSync(fichero)
const nombre = fichero.split('/').pop()!

// La CPU del proceso (lo que mide el tope de la función), en ms.
const cpu = () => { const u = (Deno as unknown as { cpuUsage: () => { user: number; system: number } }).cpuUsage(); return (u.user + u.system) / 1000 }
type Pide = { fase: Llamada['fase']; desde?: number; trozo?: number; estado?: Estado; existente?: string }
let pide: Pide | null = reanudar ? JSON.parse(Deno.readTextFileSync(reanudar)) : { fase: 'alta' }
const medidas: { llamada: string; cpu_ms: number; ms: number; estado_kb: number }[] = []
let ultimo: Paso | null = null
for (let vuelta = 0; pide && vuelta < 1000; vuelta++) {
  const ll: Llamada = { fase: pide.fase, desde: pide.desde ?? 0, trozo: pide.trozo ?? 0, estado: pide.estado ?? null, existente: pide.existente ?? null }
  if (pararEn != null && ll.fase === 'libros' && ll.trozo === Number(pararEn)) { console.log(`— Simulo que la función se cae en el trozo ${pararEn}: pide para reanudar —`); console.log(JSON.stringify({ reanudar: { ...ll, estado: undefined } })); Deno.writeTextFileSync('/tmp/imp3-reanudar.json', JSON.stringify(ll)); break }
  let sig: Pide | null = null
  const c0 = cpu(), t0 = performance.now()
  await imp.importarUno(nombre, bytes, ll, (p) => {
    ultimo = p
    if (p.fase === 'siguiente') sig = { fase: p.siguiente, desde: p.desde, trozo: p.trozo, estado: p.estado }
    if (p.fase === 'trozo') Deno.stdout.writeSync(new TextEncoder().encode(`  ${p.texto}\n`))
    if (p.fase === 'parado') console.log('PARADO:', p.texto)
    if (p.fase === 'pregunta') { console.log('PREGUNTA:', JSON.stringify(p.existe)); if (si) sig = { fase: 'alta', existente: p.existe.company_id } }
    if (p.fase === 'fin') console.log('FIN:', JSON.stringify({ ok: p.resultado.ok, texto: p.resultado.texto }))
  })
  medidas.push({ llamada: `${ll.fase}${ll.fase === 'libros' ? ` ${ll.trozo}` : ''}`, cpu_ms: Math.round(cpu() - c0), ms: Math.round(performance.now() - t0), estado_kb: sig ? Math.round(JSON.stringify((sig as { estado?: unknown }).estado ?? {}).length / 1024) : 0 })
  if (ll.fase === 'alta' && despues && sig && (sig as Pide).fase !== 'alta') {
    const emp = (sig as { estado: Estado }).estado.company_id
    await cli.query(Deno.readTextFileSync(despues).replaceAll(':empresa', `'${emp}'`))
    console.log(`  (preparada la base tras el alta: ${despues})`)
  }
  pide = sig
}
const peor = medidas.reduce((a, b) => (b.cpu_ms > a.cpu_ms ? b : a), medidas[0])
console.log(JSON.stringify({ llamadas: medidas.length, peor_cpu: peor, cpu_total_ms: medidas.reduce((s, m) => s + m.cpu_ms, 0), ms_total: medidas.reduce((s, m) => s + m.ms, 0) }))
Deno.writeTextFileSync('/tmp/imp3-medidas.json', JSON.stringify({ medidas, ultimo }, null, 1))
await cli.end()
