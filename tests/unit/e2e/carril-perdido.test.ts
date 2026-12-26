// tests/unit/e2e/carril-perdido.test.ts
//
// 06/12 · El carril perdido. Staging dejó de contestar 13 min (07:48-08:01,
// HTTP 504/520/521); la conexión del guardián del trozo 3/3 de la entera
// 47623942727 se cayó con él y su cerrojo (4203, 1) se fue sin avisar. A las
// 08:23:30 otra e2e (47627350641) vio el carril 1 libre, lo cogió, borró sus
// 25.321 filas y le cambió las claves; el trozo siguió y dio 522 «No se pudo
// entrar … HTTP 400» que no eran del PR. Lo que se fija aquí, contra un
// Postgres DE VERDAD (regla 31) con el carril.sh y el dueno.sql de verdad, y
// un `gh` falso que dice si un job sigue en marcha:
//   (b) un carril cuyo guardián se ha caído y que no late NO se coge mientras
//       GitHub diga que su job sigue; se coge cuando ha acabado;
//   (a) el que lo pierde lo sabe: «comprobar» sale en rojo diciendo de quién
//       es, y al soltar no borra lo del otro;
//   y si solo se cayó la conexión, el carril sigue siendo suyo: se rehace el guardián.

import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

const raiz = resolve(__dirname, '../../..')
const bin = (() => {
  const base = '/usr/lib/postgresql'
  if (!existsSync(base)) return null
  const v = readdirSync(base).filter((d) => existsSync(join(base, d, 'bin', 'pg_ctl'))).sort().pop()
  return v ? join(base, v, 'bin') : null
})()
const listo = !!bin && spawnSync('psql', ['--version']).status === 0 && spawnSync('flock', ['--version']).status === 0
const PUERTO = String(58000 + Math.floor(Math.random() * 900))
let dir = ''
const comoPostgres = userInfo().uid === 0
const run = (exe: string, args: string[]) =>
  comoPostgres ? spawnSync('runuser', ['-u', 'postgres', '--', exe, ...args], { encoding: 'utf8' }) : spawnSync(exe, args, { encoding: 'utf8' })
const url = () => `postgresql://postgres@/postgres?host=${dir}&port=${PUERTO}`
function sql(q: string): string {
  const r = spawnSync('psql', [url(), '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
  return r.stdout.trim()
}

// Un `gh` falso: el id del job de este runner ($JOB_FALSO) y, por job, su
// estado en $dir/gh/<id> («in_progress» si no hay fichero).
function ghFalso(): string {
  const f = join(dir, 'gh')
  writeFileSync(f, `#!/usr/bin/env bash
case "$2" in
  */attempts/*/jobs*) echo "$JOB_FALSO" ;;
  */actions/jobs/*) id=\${2##*/}; cat "${dir}/gh-$id" 2>/dev/null || echo in_progress ;;
esac
`)
  chmodSync(f, 0o755)
  return f
}
const acabado = (job: string) => writeFileSync(join(dir, `gh-${job}`), 'completed\n')

const vivos: string[] = []
const entorno = (yo: string, cdir: string, job: string, extra: Record<string, string> = {}) => ({
  ...process.env, DB_URL: url(), PSQL: join(bin!, 'psql'), CARRIL_DIR: cdir, CARRIL_YO: yo,
  CARRIL_MAX: '1', CARRIL_LATIDO_S: '1', CARRIL_CADUCA_CARRIL_S: '3', CARRIL_COLA_S: '1', CARRIL_ESPERA_MIN: '0',
  CARRIL_SIN_CONTACTO_MIN: '0', CARRIL_GH: ghFalso(), GITHUB_REPOSITORY: 'Llorente29/prueba', GITHUB_RUN_ID: '1',
  GITHUB_RUN_ATTEMPT: '1', RUNNER_NAME: `runner-${job}`, JOB_FALSO: job, ...extra,
})
const carril = (op: string, yo: string, cdir: string, job: string, extra: Record<string, string> = {}) => {
  const r = spawnSync('bash', [join(raiz, 'scripts/e2e/carril.sh'), op], { encoding: 'utf8', env: entorno(yo, cdir, job, extra) })
  return { status: r.status, salida: r.stdout + r.stderr }
}
const carpeta = () => { const d = mkdtempSync(join(tmpdir(), 'carril-')); vivos.push(d); return d }
const leer = (cdir: string, f: string) => readFileSync(join(cdir, f), 'utf8').trim()
const bpid = (cdir: string) => leer(cdir, 'guardian.log').split('\n').find((l) => l.startsWith('pid '))?.split(' ')[1]
const esperaMs = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Como el 06/12: staging se cae y la conexión del guardián se va con él (su cerrojo, también). */
function caeLaConexion(cdir: string) {
  sql(`select pg_terminate_backend(${bpid(cdir)})`)
}
function matar(cdir: string, f: string) {
  try { process.kill(Number(leer(cdir, f)), 'SIGKILL') } catch { /* ya muerto */ }
}
/** Sin latir desde hace rato (lo que pasa mientras staging no contesta). */
const sinLatir = (n: number) => sql(`update e2e_carril.dueno set latido_at = now() - interval '10 min' where n = ${n}`)

describe.skipIf(!listo)('el carril perdido (en un Postgres de verdad)', () => {
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'perdido-'))
    if (comoPostgres) { chmodSync(dir, 0o777); chownSync(dir, Number(run('id', ['-u']).stdout.trim()), Number(run('id', ['-g']).stdout.trim())) }
    const ini = run(join(bin!, 'initdb'), ['-D', join(dir, 'datos'), '-A', 'trust', '-U', 'postgres', '--no-sync'])
    if (ini.status !== 0) throw new Error(ini.stderr)
    const arr = run(join(bin!, 'pg_ctl'), ['-D', join(dir, 'datos'), '-o', `-k ${dir} -p ${PUERTO} -c listen_addresses='' -c fsync=off`, '-w', 'start', '-l', join(dir, 'log')])
    if (arr.status !== 0) throw new Error(arr.stderr || readFileSync(join(dir, 'log'), 'utf8'))
    sql(`create table public.accounts (id uuid primary key)`)
  }, 60_000)

  afterEach(() => {
    for (const d of vivos.splice(0)) { matar(d, 'vigilante.pid'); matar(d, 'guardian.pid'); rmSync(d, { recursive: true, force: true }) }
    sql(`select pg_terminate_backend(pid) from pg_stat_activity where application_name like 'e2e-carril%' or application_name = 'rama vieja'`)
    if (sql(`select to_regclass('e2e_carril.dueno') is not null`) === 't') sql(`delete from e2e_carril.dueno`)
  })

  afterAll(() => {
    if (!dir) return
    run(join(bin!, 'pg_ctl'), ['-D', join(dir, 'datos'), '-m', 'immediate', 'stop'])
    rmSync(dir, { recursive: true, force: true })
  })

  it('coger: la fila con su token y su job, y el cerrojo; el carril, de nadie más', () => {
    const a = carpeta(), b = carpeta()
    const r = carril('coger', 'run 10 · trozo 3/3', a, '901')
    expect(r.status, r.salida).toBe(0)
    expect(leer(a, 'numero')).toBe('1')
    expect(sql(`select n || ' ' || trabajo || ' ' || quien from e2e_carril.dueno`)).toBe('1 901 e2e-carril run 10 · trozo 3/3')
    expect(sql(`select count(*) from pg_locks where locktype = 'advisory' and classid = 4203 and objid = 1 and granted and pid = ${bpid(a)}`)).toBe('1')
    // Otro, con el único carril cogido: espera su turno y, al acabarse la espera, dice quién lo tiene.
    const otro = carril('coger', 'run 11 · trozo 1/1', b, '902')
    expect(otro.status).toBe(1)
    expect(otro.salida).toMatch(/Los 1 carriles siguen cogidos tras 0 min de espera\. Los tienen: carril 1: e2e-carril run 10 · trozo 3\/3 \(latido hace \d+ s\)/)
  }, 30_000)

  it('(b) el 06/12: se cae la conexión del guardián y el carril no late; mientras su job siga en marcha, nadie lo coge', () => {
    const a = carpeta(), b = carpeta()
    expect(carril('coger', 'run 10 · trozo 3/3', a, '901').status).toBe(0)
    matar(a, 'vigilante.pid')
    caeLaConexion(a)
    sinLatir(1)
    // El cerrojo se ha ido (lo que vio la e2e de las 08:23:30)…
    expect(sql(`select count(*) from pg_locks where locktype = 'advisory' and classid = 4203 and objid = 1 and granted`)).toBe('0')
    // …pero la fila sigue y GitHub dice que su job está en marcha: no se toca.
    const otro = carril('coger', 'run 47627350641 · trozo 1/1', b, '902')
    expect(otro.status, otro.salida).toBe(1)
    expect(otro.salida).toContain('pero su job sigue en marcha: no se toca')
    expect(sql(`select trabajo from e2e_carril.dueno where n = 1`)).toBe('901')
  }, 30_000)

  it('(b) cuando su job ha acabado (el runner murió sin soltar), el siguiente sí lo coge', () => {
    const a = carpeta(), b = carpeta()
    expect(carril('coger', 'run 10 · trozo 3/3', a, '901').status).toBe(0)
    matar(a, 'vigilante.pid'); matar(a, 'guardian.pid'); caeLaConexion(a)
    sinLatir(1)
    acabado('901')
    const otro = carril('coger', 'run 12 · trozo 1/1', b, '903')
    expect(otro.status, otro.salida).toBe(0)
    expect(sql(`select trabajo from e2e_carril.dueno where n = 1`)).toBe('903')
  }, 30_000)

  it('(a) el que lo ha perdido lo sabe: comprobar sale en rojo diciendo de quién es, y al soltar no borra lo del otro', () => {
    const a = carpeta(), b = carpeta()
    expect(carril('coger', 'run 10 · trozo 3/3', a, '901').status).toBe(0)
    matar(a, 'vigilante.pid'); caeLaConexion(a)
    sinLatir(1)
    acabado('901') // GitHub se equivoca o tarda: aun así, el que lo tenía para.
    expect(carril('coger', 'run 12 · trozo 1/1', b, '903').status).toBe(0)
    const c = carril('comprobar', 'run 10 · trozo 3/3', a, '901')
    expect(c.status).toBe(1)
    expect(c.salida).toMatch(/::error title=Carril perdido::El carril 1 ya no es de este trozo \(\d\d:\d\d:\d\d UTC · ahora es de e2e-carril run 12 · trozo 1\/1 desde \d\d:\d\d:\d\d UTC\)\. Paro aquí/)
    const s = carril('soltar', 'run 10 · trozo 3/3', a, '901')
    expect(s.salida).toContain('El carril 1 ya no era de este trozo')
    expect(s.salida).toContain('no lo borro, es de quien lo tiene')
    expect(s.salida).not.toContain('borrado en')
    // La fila y el cerrojo siguen siendo del otro.
    expect(sql(`select trabajo from e2e_carril.dueno where n = 1`)).toBe('903')
    expect(sql(`select count(*) from pg_locks where locktype = 'advisory' and classid = 4203 and objid = 1 and granted and pid = ${bpid(b)}`)).toBe('1')
  }, 30_000)

  it('(a) una e2e de una rama sin la tabla coge el cerrojo mientras la conexión estaba caída: también es perderlo', async () => {
    const a = carpeta()
    expect(carril('coger', 'run 10 · trozo 3/3', a, '901').status).toBe(0)
    matar(a, 'vigilante.pid'); caeLaConexion(a)
    const vieja = spawn('psql', [url(), '-X', '-q', '-c', `set application_name = 'rama vieja'; select pg_advisory_lock(4203, 1); select pg_sleep(60);`])
    for (let i = 0; i < 50 && sql(`select count(*) from pg_locks where locktype = 'advisory' and classid = 4203 and objid = 1 and granted`) === '0'; i++) await esperaMs(100)
    const c = carril('comprobar', 'run 10 · trozo 3/3', a, '901')
    expect(c.status).toBe(1)
    expect(c.salida).toContain('su cerrojo lo tiene rama vieja')
    vieja.kill('SIGKILL')
  }, 30_000)

  it('si solo se cayó la conexión y nadie lo ha tocado, sigue siendo suyo: el vigilante rehace el guardián', async () => {
    const a = carpeta()
    expect(carril('coger', 'run 10 · trozo 3/3', a, '901').status).toBe(0)
    const antes = bpid(a)
    caeLaConexion(a)
    // Al rehacerlo, su registro empieza vacío: un instante sin «pid» no es el guardián nuevo.
    const rehecho = () => { const p = bpid(a); return !!p && p !== antes }
    for (let i = 0; i < 60 && !rehecho(); i++) await esperaMs(100)
    expect(rehecho()).toBe(true)
    expect(sql(`select count(*) from pg_locks where locktype = 'advisory' and classid = 4203 and objid = 1 and granted and pid = ${bpid(a)}`)).toBe('1')
    const c = carril('comprobar', 'run 10 · trozo 3/3', a, '901')
    expect(c.status, c.salida).toBe(0)
  }, 30_000)

  it('staging no contesta: comprobar espera hasta CARRIL_SIN_CONTACTO_MIN y entonces para en rojo, diciéndolo', () => {
    const a = carpeta()
    expect(carril('coger', 'run 10 · trozo 3/3', a, '901').status).toBe(0)
    matar(a, 'vigilante.pid')
    const c = carril('comprobar', 'run 10 · trozo 3/3', a, '901', { DB_URL: `postgresql://postgres@/postgres?host=${dir}&port=1` })
    expect(c.status).toBe(1)
    expect(c.salida).toMatch(/::error title=Staging no contesta::Staging no contesta desde las \d\d:\d\d:\d\d UTC \(0 min\)/)
  }, 30_000)

  // 08/12 · El cuelgue de la #995 y de la noche de main del 06/12: staging cae con un psql
  // a medias dentro de asegurar, ese psql no vuelve nunca y el trozo espera 3 h. Con el tope
  // de las llamadas cortas (CARRIL_Q_MAX_S) y del flock, sale en rojo diciendo que no contesta.
  it('un psql que se queda colgado (staging caído a mitad): comprobar no espera para siempre', () => {
    const a = carpeta()
    expect(carril('coger', 'run 10 · trozo 3/3', a, '901').status).toBe(0)
    matar(a, 'vigilante.pid')
    const colgado = join(a, 'psql-colgado')
    writeFileSync(colgado, '#!/usr/bin/env bash\nsleep 600\n')
    chmodSync(colgado, 0o755)
    const t0 = Date.now()
    const c = carril('comprobar', 'run 10 · trozo 3/3', a, '901', { PSQL: colgado, CARRIL_Q_MAX_S: '2', CARRIL_FLOCK_MAX_S: '5' })
    expect(Date.now() - t0).toBeLessThan(20_000)
    expect(c.status).toBe(1)
    expect(c.salida).toMatch(/Staging no contesta/)
  }, 40_000)
})

describe('el carril perdido: los tiempos de verdad', () => {
  it('quien quiere un carril que no late pregunta a GitHub; sin respuesta, espera más que el tope de un trozo', () => {
    const sh = readFileSync(join(raiz, 'scripts/e2e/carril.sh'), 'utf8')
    const huerfano = Number(/HUERFANO_MIN=\$\{CARRIL_HUERFANO_MIN:-(\d+)\}/.exec(sh)?.[1])
    const latido = Number(/LATIDO_S=\$\{CARRIL_LATIDO_S:-(\d+)\}/.exec(sh)?.[1])
    const caduca = Number(/CADUCA_CARRIL_S=\$\{CARRIL_CADUCA_CARRIL_S:-(\d+)\}/.exec(sh)?.[1])
    const wf = readFileSync(join(raiz, '.github/workflows/e2e-staging-conta.yml'), 'utf8')
    const tope = Number(/name: trozo [\s\S]*?timeout-minutes: (\d+)/.exec(wf)?.[1])
    expect(huerfano).toBeGreaterThan(tope)
    expect(latido * 4).toBeLessThanOrEqual(caduca)
    // El paso que coge el carril tiene con qué preguntar a GitHub.
    const paso = wf.slice(wf.indexOf('- name: Carril · esperar su turno y coger uno'))
    expect(paso.slice(0, 500)).toContain('GH_TOKEN: ${{ github.token }}')
  })
})
