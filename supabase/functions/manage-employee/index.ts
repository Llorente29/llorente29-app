// supabase/functions/manage-employee/index.ts
// Edge Function: gestiona el ciclo de vida del empleado-con-cuenta.
// Acciones: create, deactivate, reactivate, delete_permanent.
//
// MODELO C1 (sesión 25/05/2026): el trabajador accede con USUARIO + CONTRASEÑA
// PREFIJADA. NO usa email real ni magic link. Internamente se crea un auth.user
// con email SINTÉTICO {username}@empleado.folvy.app que el trabajador nunca ve.
// El login traduce el username a ese email sintético antes de signInWithPassword.
//
// El frontend llama así (autenticado con sesión de admin):
//   POST /functions/v1/manage-employee
//   Body create: { action: 'create', employee: { name, username, password, ... } }
//
// IMPORTANTE: solo admins pueden invocar esta función.
// La verificación se hace consultando user_profiles del caller.
// Y ser admin no basta: cada trabajador y cada local que llega se comprueba
// contra SU cuenta (y su límite por empresa) en access.ts.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  checkOwnCredentials,
  checkOwnLocations,
  checkOwnCompany,
  checkTargetRole,
  isLimitedCaller,
  isPlatformAdmin,
  loadOwnEmployee,
  loadOwnProfile,
} from "./access.ts";

type Action = "create" | "deactivate" | "reactivate" | "delete_permanent" | "set_password" | "grant_access" | "generate_access_link";

// Dominio sintético interno. NO necesita estar verificado en Resend: nunca se
// envía correo a estas direcciones; son sólo el identificador en auth.users.
const SYNTHETIC_EMAIL_DOMAIN = "empleado.folvy.app";

interface EmployeeData {
  name: string;
  username: string; // C1: identificador de login (sin @). Requerido en create.
  password: string; // C1: contraseña prefijada elegida por el manager. Requerida en create.
  dni?: string;
  phone?: string;
  email?: string; // OPCIONAL e informativo (notificaciones futuras). NO es la llave de acceso.
  position?: string;
  department?: string;
  contractType?: string;
  locationId?: string;
  companyId?: string; // LSE1b: la empresa abierta en Sumied (la base comprueba que sea de la cuenta).
  assignedLocations?: string[];
  weeklyHours?: number;
  salary?: number;
  startDate?: string;
  endDate?: string;
  pin?: string;
  birthDate?: string;
  trialPeriodDays?: number;
  role?: "worker" | "manager"; // C1: rol del user_profile. Por defecto "worker". NUNCA admin desde el alta.
  // ENCARGO CODE (14/08) feat/f0-responsable-de-local, §4.bis — si role='manager',
  // AMBOS son obligatorios (validado server-side, defensa en profundidad): la
  // creación del usuario y la aplicación de sus locales/permisos son un solo
  // paso, no dos. managerPermissions ya viene en snake_case (columnas reales
  // de manager_permissions) — el cliente arma el objeto desde una plantilla
  // TypeScript (B.3); el server solo persiste, no conoce las plantillas.
  managerLocationIds?: string[];
  managerPermissions?: Record<string, boolean>;
}

interface Payload {
  action: Action;
  employee?: EmployeeData;
  employeeId?: string;
  password?: string;
  // Campos usados por la acción grant_access (dar acceso a un employee preexistente).
  username?: string;
  role?: "worker" | "manager";
  // ENCARGO CODE (14/08) feat/f0-responsable-de-local, §4.bis — mismo motivo
  // que en EmployeeData: obligatorios cuando role='manager', mismo paso.
  managerLocationIds?: string[];
  managerPermissions?: Record<string, boolean>;
  // Usado por generate_access_link: a dónde aterriza el trabajador tras verificar
  // el enlace (pantalla de claim). Debe estar en la allowlist de Redirect URLs de
  // Supabase Auth. Opcional: sin él, Supabase redirige al SITE_URL por defecto.
  redirectTo?: string;
}

// ────────────────────────────────────────
// CORS helpers
// ────────────────────────────────────────
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ ok: false, error: message }, status);
}

// ────────────────────────────────────────
// Username helpers (C1)
// ────────────────────────────────────────

// Normaliza un username: minúsculas, sin tildes/diacríticos, sólo [a-z0-9._].
// El cliente DEBERÍA enviarlo ya normalizado; aquí re-normalizamos fail-safe.
function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "") // quita diacríticos
    .replace(/[^a-z0-9._]/g, "") // sólo letras, dígitos, punto, guion bajo
    .replace(/\.{2,}/g, ".") // colapsa puntos repetidos
    .replace(/^[._]+|[._]+$/g, ""); // sin separadores al inicio/fin
}

function syntheticEmailFor(username: string): string {
  return `${username}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

// ────────────────────────────────────────
// ENCARGO CODE (14/08) feat/f0-responsable-de-local, §4.bis — "una cuenta
// con rol Responsable de local sin su fila en manager_permissions no ve
// absolutamente nada. La creación del usuario y la aplicación de su
// plantilla de permisos son un solo paso, no dos."
//
// Escribe manager_locations + manager_permissions para un user_profile
// recién creado con role='manager'. Validación server-side (defensa en
// profundidad, no solo UI): exige al menos 1 local. Compartida por
// handleCreate y handleGrantAccess para no duplicar la lógica.
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function applyManagerSetup(
  admin: any,
  userProfileId: string,
  locationIds: string[] | undefined,
  permissions: Record<string, boolean> | undefined,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!locationIds || locationIds.length === 0) {
    return { ok: false, error: "Un responsable de local necesita al menos un local asignado." };
  }

  const { error: locErr } = await admin
    .from("manager_locations")
    .insert(locationIds.map((location_id) => ({ user_profile_id: userProfileId, location_id })));
  if (locErr) {
    return { ok: false, error: `manager_locations insert failed: ${locErr.message}` };
  }

  if (permissions && Object.keys(permissions).length > 0) {
    const { error: permErr } = await admin
      .from("manager_permissions")
      .insert({ ...permissions, user_profile_id: userProfileId });
    if (permErr) {
      return { ok: false, error: `manager_permissions insert failed: ${permErr.message}` };
    }
  }

  return { ok: true };
}

// ────────────────────────────────────────
// Main handler
// ────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return errorResponse("Method not allowed", 405);

  // 1) Variables de entorno
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
    return errorResponse("Server misconfigured: missing env vars", 500);
  }

  // 2) Verificar autenticación del caller (debe ser admin)
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Missing Authorization header", 401);

  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user: callerUser }, error: callerErr } = await callerClient.auth.getUser();
  if (callerErr || !callerUser) return errorResponse("Invalid session", 401);

  // 3) Verificar que el caller es admin (verificación real con service_role).
  //    DM1 · PR 1b (30/10): el perfil de la empresa ABIERTA (_cuenta_activa,
  //    con la sesión de quien llama). Antes, «su perfil» con maybeSingle: con
  //    dos empresas fallaba (500), y no se sabía en cuál dar de alta.
  const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: cuentaAbierta, error: abiertaErr } = await callerClient.rpc("_cuenta_activa");
  if (abiertaErr) return errorResponse(`Open account error: ${abiertaErr.message}`, 500);
  if (!cuentaAbierta) return errorResponse("Forbidden: only admins can manage employees", 403);
  const { data: callerProfile, error: profileErr } = await adminClient
    .from("user_profiles")
    .select("role, active, account_id")
    .eq("user_id", callerUser.id)
    .eq("account_id", cuentaAbierta as string)
    .eq("active", true)
    .maybeSingle();

  if (profileErr) return errorResponse(`Profile fetch error: ${profileErr.message}`, 500);
  if (!callerProfile) return errorResponse("Forbidden: only admins can manage employees", 403);
  // LSE1p: además del administrador, quien tiene el perfil Laboral con «Modificar» en una cuenta con marca. Lo decide la base
  // con SU sesión (lab_puedo_gestionar); lo que puede tocar se comprueba después, pieza a pieza (access.ts).
  if (callerProfile.role !== "admin") {
    const { data: gestiona, error: gestErr } = await callerClient.rpc("lab_puedo_gestionar");
    if (gestErr || gestiona !== cuentaAbierta) return errorResponse("Forbidden: only admins can manage employees", 403);
  }

  // 4) Parsear payload
  let payload: Payload;
  try {
    payload = await req.json();
  } catch {
    return errorResponse("Invalid JSON body", 400);
  }

  // Sin ser administrador solo se da de BAJA. Crear o abrir un acceso (alta, contraseña, enlace, reactivar) fabricaría un
  // usuario sin límites, que ve todo el despacho: eso lo sigue haciendo el administrador. Y borrar no es «Modificar».
  if (callerProfile.role !== "admin" && payload.action !== "deactivate") {
    return errorResponse("Con tu perfil puedes dar de baja. El alta y el acceso de un trabajador los hace el administrador.", 403);
  }

  // 5) Routing por acción
  const accountId: string = callerProfile.account_id;
  const actor = callerUser.id;

  switch (payload.action) {
    case "create":
      return await handleCreate(adminClient, callerClient, payload, actor, accountId);
    case "deactivate":
      return await handleDeactivate(adminClient, callerClient, payload, actor, accountId);
    case "reactivate":
      return await handleReactivate(adminClient, callerClient, payload, actor, accountId);
    case "delete_permanent":
      return await handleDeletePermanent(adminClient, callerClient, payload, actor, accountId);
    case "set_password":
      return await handleSetPassword(adminClient, callerClient, payload, actor, accountId);
    case "grant_access":
      return await handleGrantAccess(adminClient, callerClient, payload, actor, accountId);
    case "generate_access_link":
      return await handleGenerateAccessLink(adminClient, callerClient, payload, actor, accountId);
    default:
      return errorResponse(`Unknown action: ${payload.action}`, 400);
  }
});

// ────────────────────────────────────────
// ACCIÓN: CREATE (modelo C1)
// Crea empleado + auth.user (email sintético + password prefijada) + user_profile.
// El user_profile se marca welcome_completed_at + terms_accepted_at (el manager
// acepta T&C en nombre del trabajador), de modo que App.tsx NO fuerza /welcome.
// IDEMPOTENTE: si ya existe auth.user con el email sintético, se rechaza como
// username duplicado (no se reutiliza silenciosamente: en C1 el username es la
// identidad y reusarlo escondería un error del manager).
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function handleCreate(admin: any, caller: any, payload: Payload, actorUserId: string, accountId: string): Promise<Response> {
  if (!payload.employee) return errorResponse("Missing employee data", 400);
  const emp = payload.employee;

  if (!emp.name?.trim()) return errorResponse("El nombre del empleado es obligatorio", 400);

  // C1: validar username y password.
  const username = normalizeUsername(emp.username || "");
  if (username.length < 3) {
    return errorResponse("El usuario debe tener al menos 3 caracteres válidos (a-z, 0-9, . _)", 400);
  }
  if (!emp.password || emp.password.length < 6) {
    return errorResponse("La contraseña debe tener al menos 6 caracteres", 400);
  }

  const syntheticEmail = syntheticEmailFor(username);

  // Los locales que se mandan son de esta cuenta. Y un responsable de local ve
  // todas las empresas: quien tiene el acceso limitado no puede crear uno.
  const places = await checkOwnLocations(admin, [
    emp.locationId,
    ...(emp.assignedLocations ?? []),
    ...(emp.managerLocationIds ?? []),
  ], accountId);
  if (!places.ok) return errorResponse(places.error, places.status);
  const limited = await isLimitedCaller(caller);
  if (limited && emp.role === "manager") {
    return errorResponse("Con tu acceso limitado no puedes crear un responsable de local", 403);
  }

  const company = await checkOwnCompany(admin, caller, emp.companyId, accountId, limited);
  if (!company.ok) return errorResponse(company.error, company.status);

  // 1) Comprobar unicidad del username a nivel de tabla employees (índice único parcial).
  const { data: existingByUsername } = await admin
    .from("employees")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (existingByUsername) {
    return errorResponse(`El usuario "${username}" ya está en uso. Elige otro.`, 409);
  }

  // 2) Comprobar que no exista ya un auth.user con ese email sintético (consistencia).
  const { data: existingUsers } = await admin.auth.admin.listUsers();
  const existingAuth = existingUsers?.users?.find(
    (u: { email?: string }) => u.email === syntheticEmail,
  );
  if (existingAuth) {
    // No reutilizamos: en C1 el email sintético deriva del username, que ya hemos
    // verificado libre en employees. Si llega aquí, hay un huérfano en auth → error claro.
    return errorResponse(
      `Conflicto: ya existe una cuenta para el usuario "${username}". Contacta con soporte.`,
      409,
    );
  }

  // 3) Crear cuenta en auth.users CON password prefijada y email sintético confirmado.
  const { data: newAuth, error: authErr } = await admin.auth.admin.createUser({
    email: syntheticEmail,
    password: emp.password,
    email_confirm: true, // auto-confirma: no hay verificación de email en C1
    user_metadata: { display_name: emp.name, login_username: username },
  });

  if (authErr || !newAuth?.user) {
    return errorResponse(`Auth user creation failed: ${authErr?.message || "unknown"}`, 500);
  }
  const authUserId: string = newAuth.user.id;

  // 4) Crear empleado en tabla employees (incluye username; email REAL opcional/informativo).
  const employeeRow: Record<string, unknown> = {
    account_id: accountId,
    name: emp.name,
    username, // C1: identidad de login
    email: emp.email?.trim().toLowerCase() || null, // informativo, NO llave de acceso
    dni: emp.dni || null,
    phone: emp.phone || null,
    position: emp.position || null,
    department: emp.department || null,
    contract_type: emp.contractType || null,
    location_id: emp.locationId || null,
    ...(emp.companyId ? { company_id: emp.companyId } : {}),
    assigned_locations: emp.assignedLocations || null,
    weekly_hours: emp.weeklyHours || null,
    salary: emp.salary || null,
    start_date: emp.startDate || null,
    end_date: emp.endDate || null,
    pin: emp.pin || null,
    birth_date: emp.birthDate || null,
    trial_period_days: emp.trialPeriodDays || null,
    active: true,
  };

  const { data: newEmployee, error: empErr } = await admin
    .from("employees")
    .insert(employeeRow)
    .select()
    .single();

  if (empErr || !newEmployee) {
    // Rollback: borrar el auth.user recién creado para no dejar huérfanos.
    await admin.auth.admin.deleteUser(authUserId);
    return errorResponse(`Employee insert failed: ${empErr?.message || "unknown"}`, 500);
  }

  // Con el acceso limitado, el trabajador nuevo tiene que quedar a la vista.
  if (limited) {
    const seen = await loadOwnEmployee(admin, caller, newEmployee.id, accountId);
    if (!seen.ok) {
      await admin.from("employees").delete().eq("id", newEmployee.id);
      await admin.auth.admin.deleteUser(authUserId);
      return errorResponse("Con tu acceso limitado no puedes dar de alta a este trabajador", 403);
    }
  }

  // 5) Crear user_profile y welcome+terms YA marcados (C1: sin /welcome).
  //    El constraint user_profiles_welcome_requires_terms exige terms <= welcome.
  //
  //    SEGURIDAD — lista blanca estricta del rol: el alta SOLO puede crear
  //    "worker" o "manager". Cualquier otro valor (incluido "admin" o undefined)
  //    cae a "worker" por defecto. Esto cierra el riesgo de escalada a admin
  //    desde el cliente: un admin existente puede crear encargados/trabajadores,
  //    pero NUNCA otro admin a través de esta Edge Function. La creación de
  //    admins se hace por otra vía (portería / SQL directo), fuera del alcance
  //    de manage-employee.
  const requestedRole = emp.role === "manager" ? "manager" : "worker";
  const nowIso = new Date().toISOString();
  const { error: profileInsertErr } = await admin.from("user_profiles").insert({
    user_id: authUserId,
    account_id: accountId, // hereda la cuenta del admin que invoca (necesario para checkAccountStatus)
    employee_id: newEmployee.id,
    role: requestedRole,
    active: true,
    display_name: emp.name,
    terms_accepted_at: nowIso, // el manager acepta T&C en nombre del trabajador (R4)
    welcome_completed_at: nowIso, // sin pantalla de welcome en C1
  });

  if (profileInsertErr) {
    // Rollback en cascada: borrar employee y auth.user.
    await admin.from("employees").delete().eq("id", newEmployee.id);
    await admin.auth.admin.deleteUser(authUserId);
    return errorResponse(`Profile insert failed: ${profileInsertErr.message}`, 500);
  }

  // 5-bis) Si es manager: locales + permisos EN EL MISMO PASO (§4.bis). Si
  //    falla, rollback en cascada completo — no se deja un manager a medias.
  if (requestedRole === "manager") {
    const { data: newProfile, error: newProfileErr } = await admin
      .from("user_profiles")
      .select("id")
      .eq("user_id", authUserId)
      .eq("account_id", accountId)
      .single();

    if (newProfileErr || !newProfile) {
      await admin.from("user_profiles").delete().eq("user_id", authUserId);
      await admin.from("employees").delete().eq("id", newEmployee.id);
      await admin.auth.admin.deleteUser(authUserId);
      return errorResponse(`No se pudo releer el perfil recién creado: ${newProfileErr?.message || "unknown"}`, 500);
    }

    const setup = await applyManagerSetup(admin, newProfile.id, emp.managerLocationIds, emp.managerPermissions);
    if (!setup.ok) {
      await admin.from("manager_locations").delete().eq("user_profile_id", newProfile.id);
      await admin.from("manager_permissions").delete().eq("user_profile_id", newProfile.id);
      await admin.from("user_profiles").delete().eq("id", newProfile.id);
      await admin.from("employees").delete().eq("id", newEmployee.id);
      await admin.auth.admin.deleteUser(authUserId);
      return errorResponse(setup.error, 400);
    }
  }

  // 6) Audit log.
  await admin.from("security_audit_log").insert({
    actor_user_id: actorUserId,
    target_user_id: authUserId,
    action: "employee_created",
    details: {
      employee_id: newEmployee.id,
      employee_name: emp.name,
      username,
      synthetic_email: syntheticEmail,
      model: "C1",
      role: requestedRole,
    },
  });

  // NOTA: en C1 NO se envía email al trabajador. El manager recibe el usuario y la
  // contraseña en la UI (StaffPage) para entregárselos en mano.
  return jsonResponse({
    ok: true,
    employee: newEmployee,
    authUserId,
    username, // el cliente lo muestra al manager
  });
}

// ────────────────────────────────────────
// ACCIÓN: DEACTIVATE
// Marca empleado y user_profile como inactivos. NO borra el auth.user.
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function handleDeactivate(admin: any, caller: any, payload: Payload, actorUserId: string, accountId: string): Promise<Response> {
  const own = await loadOwnEmployee(admin, caller, payload.employeeId, accountId);
  if (!own.ok) return errorResponse(own.error, own.status);
  const { employee } = own;
  const link = await loadOwnProfile(admin, employee.id, accountId);
  if (!link.ok) return errorResponse(link.error, link.status);
  const { profile } = link;

  if (profile) {
    const allowed = await checkTargetRole(caller, profile.role);
    if (!allowed.ok) return errorResponse(allowed.error, allowed.status);
  }

  const { error: empErr } = await admin
    .from("employees")
    .update({ active: false })
    .eq("id", employee.id)
    .eq("account_id", accountId);

  if (empErr) return errorResponse(`Employee update failed: ${empErr.message}`, 500);

  if (profile) {
    // Si el acceso no se apaga, la baja está a medias: se dice.
    const { error: profErr } = await admin.from("user_profiles").update({ active: false }).eq("id", profile.id);
    if (profErr) return errorResponse(`La ficha quedó de baja, pero su acceso sigue encendido: ${profErr.message}`, 500);
  }

  await admin.from("security_audit_log").insert({
    actor_user_id: actorUserId,
    target_user_id: profile?.user_id || null,
    action: "employee_deactivated",
    details: { employee_id: employee.id },
  });

  return jsonResponse({ ok: true, employeeId: employee.id });
}

// ────────────────────────────────────────
// ACCIÓN: REACTIVATE (modelo C1)
// Reactiva empleado y user_profile. NO envía email ni magic link (C1): el
// trabajador sigue accediendo con su usuario + contraseña existentes. Si el
// manager quiere darle una contraseña nueva, usará la regeneración de contraseña
// (acción futura), no la reactivación.
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function handleReactivate(admin: any, caller: any, payload: Payload, actorUserId: string, accountId: string): Promise<Response> {
  const own = await loadOwnEmployee(admin, caller, payload.employeeId, accountId);
  if (!own.ok) return errorResponse(own.error, own.status);
  const { employee } = own;
  const link = await loadOwnProfile(admin, employee.id, accountId);
  if (!link.ok) return errorResponse(link.error, link.status);
  const { profile } = link;

  if (profile) {
    const allowed = await checkTargetRole(caller, profile.role);
    if (!allowed.ok) return errorResponse(allowed.error, allowed.status);
  }

  const { error: empErr } = await admin
    .from("employees")
    .update({ active: true })
    .eq("id", employee.id)
    .eq("account_id", accountId);

  if (empErr) return errorResponse(`Employee update failed: ${empErr.message}`, 500);

  if (profile) {
    const { error: profErr } = await admin.from("user_profiles").update({ active: true }).eq("id", profile.id);
    if (profErr) return errorResponse(`La ficha está reactivada, pero su acceso sigue apagado: ${profErr.message}`, 500);
  }

  await admin.from("security_audit_log").insert({
    actor_user_id: actorUserId,
    target_user_id: profile?.user_id || null,
    action: "employee_reactivated",
    details: { employee_id: employee.id },
  });

  return jsonResponse({ ok: true, employeeId: employee.id });
}

// ────────────────────────────────────────
// ACCIÓN: DELETE_PERMANENT
// Elimina TODO el rastro del empleado (employees + CASCADE, user_profiles,
// manager_locations, manager_permissions, auth.users). IRREVERSIBLE.
// Sin cambios respecto al original salvo limpieza.
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function handleDeletePermanent(admin: any, caller: any, payload: Payload, actorUserId: string, accountId: string): Promise<Response> {
  const own = await loadOwnEmployee(admin, caller, payload.employeeId, accountId);
  if (!own.ok) return errorResponse(own.error, own.status);
  const { employee } = own;
  const link = await loadOwnProfile(admin, employee.id, accountId);
  if (!link.ok) return errorResponse(link.error, link.status);
  const { profile } = link;

  const auth_user_id = profile?.user_id || null;
  const user_profile_id = profile?.id || null;

  if (user_profile_id) {
    await admin.from("manager_permissions").delete().eq("user_profile_id", user_profile_id);
    await admin.from("manager_locations").delete().eq("user_profile_id", user_profile_id);
    await admin.from("user_profiles").delete().eq("id", user_profile_id);
  }

  const { error: empErr } = await admin
    .from("employees")
    .delete()
    .eq("id", employee.id)
    .eq("account_id", accountId);

  if (empErr) return errorResponse(`Employee delete failed: ${empErr.message}`, 500);

  if (auth_user_id) {
    const { data: otherProfiles, error: otherErr } = await admin
      .from("user_profiles")
      .select("id")
      .eq("user_id", auth_user_id)
      .limit(1);

    // Ante un error de la consulta, no se borra el usuario.
    if (!otherErr && (otherProfiles?.length ?? 0) === 0 && !(await isPlatformAdmin(admin, auth_user_id))) {
      const { error: authErr } = await admin.auth.admin.deleteUser(auth_user_id);
      if (authErr) console.error("Auth delete error:", authErr);
    }
  }

  await admin.from("security_audit_log").insert({
    actor_user_id: actorUserId,
    target_user_id: auth_user_id,
    action: "employee_deleted_permanently",
    details: {
      employee_id: employee.id,
      employee_name: employee.name,
      employee_username: employee.username,
      auth_user_deleted: !!auth_user_id,
    },
  });

  return jsonResponse({
    ok: true,
    employeeId: employee.id,
    authUserDeleted: !!auth_user_id,
  });
}

// ────────────────────────────────────────
// ACCIÓN: SET_PASSWORD (modelo C1)
// El manager regenera la contraseña de un empleado-con-cuenta. NO requiere
// conocer la antigua. Solo admins pueden invocar (gate ya aplicado arriba).
// El trabajador NO puede cambiar su propia contraseña en V1 (D2 de §7.7).
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function handleSetPassword(admin: any, caller: any, payload: Payload, actorUserId: string, accountId: string): Promise<Response> {
  if (!payload.password || payload.password.length < 6) {
    return errorResponse("La contraseña debe tener al menos 6 caracteres", 400);
  }
  const own = await loadOwnEmployee(admin, caller, payload.employeeId, accountId);
  if (!own.ok) return errorResponse(own.error, own.status);
  const { employee } = own;
  const link = await loadOwnProfile(admin, employee.id, accountId);
  if (!link.ok) return errorResponse(link.error, link.status);
  const { profile } = link;
  if (!profile?.user_id) {
    return errorResponse("El empleado no tiene cuenta de acceso", 404);
  }
  const allowed = await checkTargetRole(caller, profile.role);
  if (!allowed.ok) return errorResponse(allowed.error, allowed.status);
  const mine = await checkOwnCredentials(admin, profile.user_id, accountId,
    employee.username ? syntheticEmailFor(employee.username) : null);
  if (!mine.ok) return errorResponse(mine.error, mine.status);

  // Actualizar password via service_role.
  const { error: updateErr } = await admin.auth.admin.updateUserById(profile.user_id, {
    password: payload.password,
  });
  if (updateErr) {
    return errorResponse(`Auth password update failed: ${updateErr.message}`, 500);
  }

  // Audit log.
  await admin.from("security_audit_log").insert({
    actor_user_id: actorUserId,
    target_user_id: profile.user_id,
    action: "employee_password_reset",
    details: { employee_id: employee.id },
  });

  return jsonResponse({ ok: true, employeeId: employee.id });
}

// ────────────────────────────────────────
// ACCIÓN: GRANT_ACCESS (modelo C1, Pieza 6 / encargado dual)
// Da acceso a la app a un employee que YA existe (alta sin acceso → con acceso,
// o ascenso de trabajador-kiosko a worker/manager con credenciales).
//
// Diferencias vs handleCreate:
//   - El employee preexiste: NO se inserta en `employees`, solo se hace UPDATE
//     de la columna `username` (que estaba NULL para empleados sin acceso).
//   - Hay un chequeo cross-tenant explícito (access.ts): employees.account_id
//     es la cuenta del admin que invoca.
//   - Hay un chequeo de estado: si el employee ya tiene username o ya tiene
//     user_profile, se rechaza (no se "regala" un segundo acceso).
//   - SEGURIDAD: misma lista blanca del rol (worker | manager). Nunca admin.
//
// Acepto duplicación de lógica con handleCreate (la síntesis del email + la
// creación del auth.user + el insert del user_profile son casi idénticos).
// Refactor a helper compartido se difiere a sesión dedicada.
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function handleGrantAccess(admin: any, caller: any, payload: Payload, actorUserId: string, accountId: string): Promise<Response> {
  // a) Validaciones de payload
  if (!payload.employeeId) return errorResponse("Missing employeeId", 400);
  const username = normalizeUsername(payload.username || "");
  if (username.length < 3) {
    return errorResponse("El usuario debe tener al menos 3 caracteres válidos (a-z, 0-9, . _)", 400);
  }
  if (!payload.password || payload.password.length < 6) {
    return errorResponse("La contraseña debe tener al menos 6 caracteres", 400);
  }

  const syntheticEmail = syntheticEmailFor(username);

  // b) y c) El employee preexistente, de esta cuenta y a la vista de quien llama.
  const own = await loadOwnEmployee(admin, caller, payload.employeeId, accountId);
  if (!own.ok) return errorResponse(own.error, own.status);
  const { employee } = own;

  if (payload.role === "manager") {
    if (await isLimitedCaller(caller)) {
      return errorResponse("Con tu acceso limitado no puedes crear un responsable de local", 403);
    }
    const places = await checkOwnLocations(admin, payload.managerLocationIds ?? [], accountId);
    if (!places.ok) return errorResponse(places.error, places.status);
  }

  // d) Estado: el employee NO debe tener ya username ni user_profile.
  if (employee.username) {
    return errorResponse("Este empleado ya tiene acceso a la app", 409);
  }
  const { data: existingProfile } = await admin
    .from("user_profiles")
    .select("id")
    .eq("employee_id", employee.id)
    .maybeSingle();
  if (existingProfile) {
    return errorResponse("Este empleado ya tiene acceso a la app", 409);
  }

  // e) Unicidad del username pedido (excluyendo el propio employee, defensa
  //    en profundidad por si el caller envía un username que ya está libre).
  const { data: existingByUsername } = await admin
    .from("employees")
    .select("id")
    .eq("username", username)
    .neq("id", employee.id)
    .maybeSingle();

  if (existingByUsername) {
    return errorResponse(`El usuario "${username}" ya está en uso. Elige otro.`, 409);
  }

  // f) Huérfano en auth.users con el email sintético (consistencia).
  const { data: existingUsers } = await admin.auth.admin.listUsers();
  const existingAuth = existingUsers?.users?.find(
    (u: { email?: string }) => u.email === syntheticEmail,
  );
  if (existingAuth) {
    return errorResponse(
      `Conflicto: ya existe una cuenta para el usuario "${username}". Contacta con soporte.`,
      409,
    );
  }

  // g) Crear el auth.user (mismo patrón que handleCreate).
  const { data: newAuth, error: authErr } = await admin.auth.admin.createUser({
    email: syntheticEmail,
    password: payload.password,
    email_confirm: true, // auto-confirma: no hay verificación de email en C1
    user_metadata: { display_name: employee.name, login_username: username },
  });

  if (authErr || !newAuth?.user) {
    return errorResponse(`Auth user creation failed: ${authErr?.message || "unknown"}`, 500);
  }
  const authUserId: string = newAuth.user.id;

  // h) UPDATE del employee preexistente: setear su username.
  const { error: empUpdateErr } = await admin
    .from("employees")
    .update({ username })
    .eq("id", employee.id);

  if (empUpdateErr) {
    // Rollback: borrar el auth.user recién creado para no dejar huérfanos.
    await admin.auth.admin.deleteUser(authUserId);
    return errorResponse(`Employee update failed: ${empUpdateErr.message}`, 500);
  }

  // i) Lista blanca del rol — misma regla que handleCreate.
  const requestedRole = payload.role === "manager" ? "manager" : "worker";

  // j) INSERT user_profile. El constraint user_profiles_welcome_requires_terms
  //    exige terms <= welcome; los marcamos a la vez.
  const nowIso = new Date().toISOString();
  const { error: profileInsertErr } = await admin.from("user_profiles").insert({
    user_id: authUserId,
    account_id: accountId,
    employee_id: employee.id,
    role: requestedRole,
    active: true,
    display_name: employee.name,
    terms_accepted_at: nowIso,
    welcome_completed_at: nowIso,
  });

  if (profileInsertErr) {
    // Rollback en cascada: revertir el username y borrar el auth.user. NO se
    // borra el employee (preexistía antes de esta acción).
    await admin.from("employees").update({ username: null }).eq("id", employee.id);
    await admin.auth.admin.deleteUser(authUserId);
    return errorResponse(`Profile insert failed: ${profileInsertErr.message}`, 500);
  }

  // j-bis) Si es manager: locales + permisos EN EL MISMO PASO (§4.bis).
  if (requestedRole === "manager") {
    const { data: newProfile, error: newProfileErr } = await admin
      .from("user_profiles")
      .select("id")
      .eq("user_id", authUserId)
      .eq("account_id", accountId)
      .single();

    if (newProfileErr || !newProfile) {
      await admin.from("user_profiles").delete().eq("user_id", authUserId);
      await admin.from("employees").update({ username: null }).eq("id", employee.id);
      await admin.auth.admin.deleteUser(authUserId);
      return errorResponse(`No se pudo releer el perfil recién creado: ${newProfileErr?.message || "unknown"}`, 500);
    }

    const setup = await applyManagerSetup(admin, newProfile.id, payload.managerLocationIds, payload.managerPermissions);
    if (!setup.ok) {
      await admin.from("manager_locations").delete().eq("user_profile_id", newProfile.id);
      await admin.from("manager_permissions").delete().eq("user_profile_id", newProfile.id);
      await admin.from("user_profiles").delete().eq("id", newProfile.id);
      await admin.from("employees").update({ username: null }).eq("id", employee.id);
      await admin.auth.admin.deleteUser(authUserId);
      return errorResponse(setup.error, 400);
    }
  }

  // k) Audit log.
  await admin.from("security_audit_log").insert({
    actor_user_id: actorUserId,
    target_user_id: authUserId,
    action: "employee_access_granted",
    details: {
      employee_id: employee.id,
      username,
      synthetic_email: syntheticEmail,
      role: requestedRole,
      model: "C1",
    },
  });

  // l) Respuesta — el cliente muestra username + password al manager.
  return jsonResponse({
    ok: true,
    employeeId: employee.id,
    username,
    role: requestedRole,
  });
}

// ────────────────────────────────────────
// ACCIÓN: GENERATE_ACCESS_LINK (modelo C1 — entrega cómoda del acceso)
// Genera un enlace mágico de Supabase para el usuario sintético del empleado.
// NO envía correo: admin.generateLink DEVUELVE el enlace; Folvy lo entrega como
// quiera (QR / copiar-enlace para WhatsApp/SMS/email manual). El enlace es de un
// solo uso y caduca según la config de Auth (OTP expiry). Reenviar = volver a
// llamar aquí (el anterior queda invalidado al generarse uno nuevo / al expirar).
// El trabajador, al abrirlo, queda con sesión iniciada SIN teclear nada.
// Solo admins (gate aplicado arriba).
// ────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function handleGenerateAccessLink(admin: any, caller: any, payload: Payload, actorUserId: string, accountId: string): Promise<Response> {
  // 1) El empleado, de esta cuenta y a la vista de quien llama.
  const own = await loadOwnEmployee(admin, caller, payload.employeeId, accountId);
  if (!own.ok) return errorResponse(own.error, own.status);
  const { employee } = own;
  if (!employee.username) {
    return errorResponse("Este empleado no tiene acceso a la app. Dale acceso primero.", 409);
  }

  // 2) Su cuenta de acceso: la de trabajador, y solo de esta cuenta. El enlace
  //    inicia sesión como él.
  const link = await loadOwnProfile(admin, employee.id, accountId);
  if (!link.ok) return errorResponse(link.error, link.status);
  const { profile } = link;
  if (!profile?.user_id) {
    return errorResponse("El empleado no tiene cuenta de acceso", 404);
  }
  const allowed = await checkTargetRole(caller, profile.role);
  if (!allowed.ok) return errorResponse(allowed.error, allowed.status);
  const mine = await checkOwnCredentials(admin, profile.user_id, accountId, syntheticEmailFor(employee.username));
  if (!mine.ok) return errorResponse(mine.error, mine.status);

  // 3) Generar el enlace mágico del usuario sintético (sin enviar correo).
  const syntheticEmail = syntheticEmailFor(employee.username);
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: syntheticEmail,
  });

  if (linkErr || !linkData?.properties?.hashed_token) {
    return errorResponse(`Link generation failed: ${linkErr?.message || "unknown"}`, 500);
  }

  // 4) Audit log — NO registramos el enlace completo: es una credencial.
  await admin.from("security_audit_log").insert({
    actor_user_id: actorUserId,
    target_user_id: profile.user_id,
    action: "employee_access_link_generated",
    details: { employee_id: employee.id, username: employee.username, model: "C1" },
  });

  // 5) Respuesta — devolvemos el token_hash (no el action_link de Supabase). El
  //    cliente arma la URL de Folvy /acceso?token_hash=...&type=magiclink y la
  //    pantalla de aterrizaje canjea el token con verifyOtp (compatible con el
  //    flujo PKCE). El token_hash es credencial de un solo uso; no se audita.
  return jsonResponse({
    ok: true,
    employeeId: employee.id,
    tokenHash: linkData.properties.hashed_token,
    type: "magiclink",
  });
}
