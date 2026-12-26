// supabase/functions/manage-employee/access.ts
// De quién es cada cosa. La función escribe con la llave de servicio, que se
// salta los permisos de la base: TODO identificador que llega del cliente
// (trabajador, local) se comprueba aquí antes de tocar nada.

export type Refusal = { ok: false; status: number; error: string };

export interface OwnEmployee {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  account_id: string;
}

const NOT_FOUND: Refusal = { ok: false, status: 404, error: "El empleado no existe" };

function failed(what: string, message: string): Refusal {
  return { ok: false, status: 500, error: `${what}: ${message}` };
}

// El trabajador tiene que ser de la cuenta abierta (si no, se responde como si
// no existiera) y quien llama tiene que verlo: `current_user_ve_persona`, con
// SU sesión, aplica además el límite por empresa (LSE1a).
// deno-lint-ignore no-explicit-any
export async function loadOwnEmployee(admin: any, caller: any, employeeId: unknown, accountId: string):
  Promise<{ ok: true; employee: OwnEmployee } | Refusal> {
  if (typeof employeeId !== "string" || !employeeId) return { ok: false, status: 400, error: "Missing employeeId" };

  const { data: employee, error } = await admin
    .from("employees")
    .select("id, name, username, email, account_id")
    .eq("id", employeeId)
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) return failed("Employee fetch error", error.message);
  if (!employee) return NOT_FOUND;

  const { data: visible, error: seeErr } = await caller.rpc("current_user_ve_persona", {
    p_employee_id: employee.id,
    p_account_id: accountId,
  });
  if (seeErr) return failed("Permission check error", seeErr.message);
  if (visible !== true) return { ok: false, status: 403, error: "No tienes acceso a este empleado" };

  return { ok: true, employee };
}

// LSE1b: la empresa que manda el cliente es de la cuenta abierta y quien llama la
// ve. Con acceso limitado y varias empresas, además, hay que mandarla: si no, se
// crearía a alguien que luego no ve.
// deno-lint-ignore no-explicit-any
export async function checkOwnCompany(admin: any, caller: any, companyId: unknown, accountId: string, limited: boolean):
  Promise<{ ok: true } | Refusal> {
  if (companyId === undefined || companyId === null || companyId === "") {
    if (!limited) return { ok: true };
    const { data, error } = await admin.from("company").select("id").eq("account_id", accountId).eq("is_active", true).limit(2);
    if (error) return failed("Company fetch error", error.message);
    return (data?.length ?? 0) > 1 ? { ok: false, status: 400, error: "Falta la empresa del trabajador" } : { ok: true };
  }
  const no: Refusal = { ok: false, status: 403, error: "No tienes acceso a esa empresa" };
  if (typeof companyId !== "string") return no;
  const { data, error } = await admin.from("company").select("id").eq("id", companyId).eq("account_id", accountId).maybeSingle();
  if (error) return failed("Company fetch error", error.message);
  if (!data) return no;
  const { data: visible, error: seeErr } = await caller.rpc("_acc_ve_empresa", { p_company: companyId });
  if (seeErr) return failed("Permission check error", seeErr.message);
  return visible === true ? { ok: true } : no;
}

// El perfil de ese trabajador EN ESTA cuenta.
// deno-lint-ignore no-explicit-any
export async function loadOwnProfile(admin: any, employeeId: string, accountId: string):
  Promise<{ ok: true; profile: { id: string; user_id: string; role: string } | null } | Refusal> {
  const { data, error } = await admin
    .from("user_profiles")
    .select("id, user_id, role")
    .eq("employee_id", employeeId)
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) return failed("Profile fetch error", error.message);
  return { ok: true, profile: data ?? null };
}

// deno-lint-ignore no-explicit-any
export async function isPlatformAdmin(admin: any, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("platform_admins").select("user_id").eq("user_id", userId).eq("active", true).limit(1);
  // Ante la duda, sí: protege.
  return !!error || (data?.length ?? 0) > 0;
}

// Quien tiene el acceso limitado no entra como alguien que no lo tiene: solo
// gestiona el acceso de trabajadores.
// deno-lint-ignore no-explicit-any
export async function checkTargetRole(caller: any, role: string): Promise<{ ok: true } | Refusal> {
  if (role === "worker" || !(await isLimitedCaller(caller))) return { ok: true };
  return { ok: false, status: 403, error: "Con tu acceso limitado solo puedes gestionar el acceso de trabajadores" };
}

// La contraseña y el enlace de entrada valen para TODO lo que ese usuario puede
// abrir. Solo se tocan si es un usuario de trabajador (el correo interno de su
// nombre de usuario), de esta cuenta y de ninguna otra.
// deno-lint-ignore no-explicit-any
export async function checkOwnCredentials(admin: any, userId: string, accountId: string, expectedEmail: string | null):
  Promise<{ ok: true } | Refusal> {
  const refusal: Refusal = {
    ok: false,
    status: 403,
    error: "Ese acceso no se gestiona desde aquí: la persona entra con su propio correo o usa también otra cuenta.",
  };

  const { data: profiles, error } = await admin.from("user_profiles").select("account_id").eq("user_id", userId);
  if (error) return failed("Profile fetch error", error.message);
  if ((profiles ?? []).some((p: { account_id: string | null }) => p.account_id !== accountId)) return refusal;
  if (await isPlatformAdmin(admin, userId)) return refusal;

  const { data: auth, error: authErr } = await admin.auth.admin.getUserById(userId);
  if (authErr || !auth?.user) return failed("Auth user fetch error", authErr?.message || "unknown");
  if (!expectedEmail || (auth.user.email ?? "").toLowerCase() !== expectedEmail) return refusal;

  return { ok: true };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Todos los locales que llegan del cliente tienen que ser de la cuenta.
// deno-lint-ignore no-explicit-any
export async function checkOwnLocations(admin: any, ids: unknown[], accountId: string):
  Promise<{ ok: true } | Refusal> {
  const given = ids.filter((id) => id !== undefined && id !== null && id !== "");
  // Solo textos con forma de identificador: `.in()` pasa a texto lo que le den y
  // una lista anidada contaría como uno y traería varias filas.
  if (!given.every((id) => typeof id === "string" && UUID.test(id))) {
    return { ok: false, status: 400, error: "Local no válido" };
  }
  const wanted = [...new Set((given as string[]).map((id) => id.toLowerCase()))];
  if (wanted.length === 0) return { ok: true };
  const { data, error } = await admin.from("locations").select("id").eq("account_id", accountId).in("id", wanted);
  if (error) return failed("Location fetch error", error.message);
  const own = new Set((data ?? []).map((l: { id: string }) => l.id.toLowerCase()));
  if (!wanted.every((id) => own.has(id))) return { ok: false, status: 403, error: "Hay un local que no es de esta cuenta" };
  return { ok: true };
}

// ¿Quien llama tiene su acceso limitado (por empresa u otro)? Ante la duda, sí.
// deno-lint-ignore no-explicit-any
export async function isLimitedCaller(caller: any): Promise<boolean> {
  const { data, error } = await caller.rpc("_acc_libre");
  return !!error || data !== true;
}
