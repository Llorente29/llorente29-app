// manage-employee escribe con la llave de servicio: aquí se ejecuta la función
// entera, con una base en memoria, y se comprueba que un administrador de la
// cuenta A no puede tocar nada de la cuenta B con ninguna de sus acciones.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { beforeEach, describe, expect, it } from 'vitest'

type Row = Record<string, unknown>

const LOC_A = '00000000-0000-4000-8000-00000000000a'
const LOC_A2 = '00000000-0000-4000-8000-0000000000a2'
const LOC_B = '00000000-0000-4000-8000-00000000000b'

const DIR = path.resolve(__dirname, '../../../supabase/functions/manage-employee')

let db: Record<string, Row[]>
let authUsers: { id: string; email: string }[]
let authCalls: string[]
let visible: (employeeId: string) => boolean
let limited: boolean
let gestiona: boolean
let next = 0

function from(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
  let values: Row[] = []
  let max = Infinity
  const run = () => {
    const rows = (db[table] ??= [])
    if (op === 'insert') {
      const added = values.map((v) => ({ id: `new-${++next}`, ...v }))
      rows.push(...added)
      return added
    }
    const hit = rows.filter((r) => filters.every((f) => f(r)))
    if (op === 'update') hit.forEach((r) => Object.assign(r, values[0]))
    if (op === 'delete') db[table] = rows.filter((r) => !hit.includes(r))
    return hit.slice(0, max)
  }
  const one = () => ({ data: run()[0] ?? null, error: null })
  const q = {
    select: () => q,
    insert: (v: Row | Row[]) => ((op = 'insert'), (values = [v].flat()), q),
    update: (v: Row) => ((op = 'update'), (values = [v]), q),
    delete: () => ((op = 'delete'), q),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
    in: (c: string, v: unknown[]) => (filters.push((r) => v.map(String).join(',').split(',').includes(String(r[c]))), q),
    limit: (n: number) => ((max = n), q),
    maybeSingle: async () => one(),
    single: async () => one(),
    then: (ok: (x: { data: Row[]; error: null }) => unknown) => ok({ data: run(), error: null }),
  }
  return q
}

const service = {
  from,
  auth: {
    admin: {
      listUsers: async () => ({ data: { users: authUsers } }),
      getUserById: async (id: string) => ({ data: { user: authUsers.find((u) => u.id === id) ?? null }, error: null }),
      createUser: async ({ email }: { email: string }) => {
        const user = { id: `auth-${++next}`, email }
        authUsers.push(user)
        return { data: { user }, error: null }
      },
      updateUserById: async (id: string) => (authCalls.push(`password:${id}`), { error: null }),
      deleteUser: async (id: string) => (authCalls.push(`delete:${id}`), { error: null }),
      generateLink: async ({ email }: { email: string }) =>
        (authCalls.push(`link:${email}`), { data: { properties: { hashed_token: 'tok' } }, error: null }),
    },
  },
}

const caller = {
  auth: { getUser: async () => ({ data: { user: { id: 'boss' } }, error: null }) },
  rpc: async (name: string, args?: Row) => {
    if (name === '_cuenta_activa') return { data: 'A', error: null }
    if (name === '_acc_libre') return { data: !limited, error: null }
    if (name === 'lab_puedo_gestionar') return { data: gestiona ? 'A' : null, error: null }
    return { data: visible(String(args?.p_employee_id)), error: null }
  },
}

function load(): (req: Request) => Promise<Response> {
  let handler: ((req: Request) => Promise<Response>) | undefined
  const Deno = {
    env: { get: (k: string) => k },
    serve: (h: typeof handler) => { handler = h },
  }
  const modules: Record<string, unknown> = {
    'jsr:@supabase/functions-js/edge-runtime.d.ts': {},
    'jsr:@supabase/supabase-js@2': {
      createClient: (_url: string, key: string) => (key === 'SUPABASE_SERVICE_ROLE_KEY' ? service : caller),
    },
  }
  const run = (file: string) => {
    const js = ts.transpileModule(readFileSync(path.join(DIR, file), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    const exports: Row = {}
    new Function('exports', 'require', 'Deno', js)(
      exports, (id: string) => (id === './access.ts' ? run('access.ts') : modules[id]), Deno,
    )
    return exports
  }
  run('index.ts')
  return handler!
}

async function call(body: Row) {
  const res = await load()(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(body) }))
  return { status: res.status, body: (await res.json()) as Row }
}

const employee = (id: string, account: string, username: string | null) =>
  ({ id, account_id: account, name: id, username, email: null, active: true })
const profile = (user: string, account: string, employeeId: string | null, role = 'worker') =>
  ({ id: `p-${user}-${account}`, user_id: user, account_id: account, employee_id: employeeId, role, active: true })

beforeEach(() => {
  visible = () => true
  limited = false
  gestiona = false
  authCalls = []
  authUsers = [
    { id: 'u-own', email: 'own@empleado.folvy.app' },
    { id: 'u-other', email: 'other@empleado.folvy.app' },
  ]
  db = {
    employees: [employee('e-own', 'A', 'own'), employee('e-other', 'B', 'other'), employee('e-new', 'A', null)],
    user_profiles: [profile('boss', 'A', null, 'admin'), profile('u-own', 'A', 'e-own'), profile('u-other', 'B', 'e-other')],
    locations: [{ id: LOC_A, account_id: 'A' }, { id: LOC_A2, account_id: 'A' }, { id: LOC_B, account_id: 'B' }],
    platform_admins: [],
    manager_locations: [],
    manager_permissions: [],
  }
})

const ON_EMPLOYEE: Row[] = [
  { action: 'deactivate' },
  { action: 'reactivate' },
  { action: 'delete_permanent' },
  { action: 'set_password', password: 'secreto1' },
  { action: 'grant_access', username: 'nuevo', password: 'secreto1' },
  { action: 'generate_access_link' },
]

describe('manage-employee · solo lo de la cuenta de quien llama', () => {
  it.each(ON_EMPLOYEE)('$action sobre un trabajador de otra cuenta: 404 y no cambia nada', async (body) => {
    const before = JSON.stringify([db, authUsers])
    const res = await call({ ...body, employeeId: 'e-other' })
    expect(res.status).toBe(404)
    expect(JSON.stringify([db, authUsers])).toBe(before)
    expect(authCalls).toEqual([])
  })

  it.each(ON_EMPLOYEE)('$action sobre un trabajador de una empresa que no ve: 403 y no cambia nada', async (body) => {
    visible = () => false
    const before = JSON.stringify([db, authUsers])
    const res = await call({ ...body, employeeId: 'e-own' })
    expect(res.status).toBe(403)
    expect(JSON.stringify([db, authUsers])).toBe(before)
    expect(authCalls).toEqual([])
  })

  it('los de la propia cuenta siguen funcionando', async () => {
    const order = ['deactivate', 'reactivate', 'set_password', 'generate_access_link', 'grant_access', 'delete_permanent']
    for (const action of order) {
      const body = ON_EMPLOYEE.find((b) => b.action === action)!
      const res = await call({ ...body, employeeId: action === 'grant_access' ? 'e-new' : 'e-own' })
      expect([action, res.status]).toEqual([action, 200])
    }
    expect(authCalls).toEqual(['password:u-own', 'link:own@empleado.folvy.app', 'delete:u-own'])
  })

  it.each(['set_password', 'generate_access_link'])('%s: no si el usuario entra también en otra cuenta', async (action) => {
    db.user_profiles.push(profile('u-own', 'B', null, 'admin'))
    const res = await call({ action, employeeId: 'e-own', password: 'secreto1' })
    expect(res.status).toBe(403)
    expect(authCalls).toEqual([])
  })

  it.each(['set_password', 'generate_access_link'])('%s: no si es de plataforma o entra con su correo', async (action) => {
    db.platform_admins = [{ user_id: 'u-own', active: true }]
    expect((await call({ action, employeeId: 'e-own', password: 'secreto1' })).status).toBe(403)
    db.platform_admins = []
    authUsers[0].email = 'persona@example.com'
    expect((await call({ action, employeeId: 'e-own', password: 'secreto1' })).status).toBe(403)
    expect(authCalls).toEqual([])
  })

  const create = (extra: Row) =>
    ({ action: 'create', employee: { name: 'N', username: 'nuevo', password: 'secreto1', ...extra } })

  it.each([
    { locationId: LOC_B },
    { assignedLocations: [LOC_A, LOC_B] },
    { role: 'manager', locationId: LOC_A, managerLocationIds: [LOC_B] },
  ])('create con un local de otra cuenta: 403 y no crea nada (%o)', async (extra) => {
    const before = JSON.stringify([db, authUsers])
    expect((await call(create(extra))).status).toBe(403)
    expect(JSON.stringify([db, authUsers])).toBe(before)
  })

  it.each([
    { assignedLocations: [[LOC_A, LOC_A2]], managerLocationIds: [LOC_B], role: 'manager' },
    { locationId: LOC_B, managerLocationIds: [[LOC_A, LOC_A2]] },
    { locationId: `${LOC_A},${LOC_A2}` },
  ])('create no deja colar un local ajeno dentro de una lista o un texto (%o)', async (extra) => {
    const before = JSON.stringify([db, authUsers])
    expect((await call(create(extra))).status).toBe(400)
    expect(JSON.stringify([db, authUsers])).toBe(before)
  })

  it.each(['set_password', 'generate_access_link', 'reactivate'])('%s: con el acceso limitado, solo sobre trabajadores', async (action) => {
    limited = true
    db.user_profiles[1].role = 'manager'
    expect((await call({ action, employeeId: 'e-own', password: 'secreto1' })).status).toBe(403)
    expect(authCalls).toEqual([])
  })

  it('create: queda en la cuenta abierta y los permisos, en el perfil recién creado', async () => {
    const res = await call(create({
      role: 'manager', locationId: LOC_A, managerLocationIds: [LOC_A],
      managerPermissions: { user_profile_id: 'p-u-other-B', can_x: true },
    }))
    expect(res.status).toBe(200)
    expect((res.body.employee as Row).account_id).toBe('A')
    expect(db.manager_permissions.map((p) => p.user_profile_id)).not.toContain('p-u-other-B')
  })

  it('con el acceso limitado no se crea un responsable de local, ni queda un alta que no ve', async () => {
    limited = true
    const before = JSON.stringify([db, authUsers])
    expect((await call(create({ role: 'manager', managerLocationIds: [LOC_A] }))).status).toBe(403)
    expect((await call({ action: 'grant_access', employeeId: 'e-new', username: 'nuevo', password: 'secreto1', role: 'manager', managerLocationIds: [LOC_A] })).status).toBe(403)
    expect(JSON.stringify([db, authUsers])).toBe(before)
    visible = () => false
    expect((await call(create({ locationId: LOC_A }))).status).toBe(403)
    expect(db.employees).toHaveLength(3)
    expect(db.user_profiles).toHaveLength(3)
  })

  it('LSE1p: sin ser administrador, solo con el perfil Laboral que gestiona; y nunca borra', async () => {
    db.user_profiles[0].role = 'worker'
    limited = true
    const before = JSON.stringify([db, authUsers])
    expect((await call({ action: 'deactivate', employeeId: 'e-own' })).status).toBe(403)
    expect(JSON.stringify([db, authUsers])).toBe(before)
    gestiona = true
    for (const body of ON_EMPLOYEE.filter((b) => b.action !== 'deactivate')) {
      expect([body.action, (await call({ ...body, employeeId: 'e-own' })).status]).toEqual([body.action, 403])
    }
    expect((await call(create({}))).status).toBe(403)
    expect(JSON.stringify([db, authUsers])).toBe(before)
    expect(authCalls).toEqual([])
    expect((await call({ action: 'deactivate', employeeId: 'e-own' })).status).toBe(200)
  })

  it('LSE1p: el perfil Laboral no da de baja a un responsable de local ni a un administrador', async () => {
    db.user_profiles[0].role = 'worker'
    db.user_profiles[1].role = 'manager'
    limited = true
    gestiona = true
    const before = JSON.stringify([db, authUsers])
    expect((await call({ action: 'deactivate', employeeId: 'e-own' })).status).toBe(403)
    expect(JSON.stringify([db, authUsers])).toBe(before)
  })
})
