// ============================================================
// Edge Function: conta-usuarios  (Administración › Usuarios, como ERP10)
//
// «Mantenimiento de usuarios» del despacho (Julio, 05/12: «en Administración les das de alta»). Con sesión: solo el
// administrador activo de esa cuenta (current_user_es_admin_de, con su propia sesión: no basta con decirlo).
//
// Cada usuario de despacho es un usuario de Supabase con un correo interno que nadie ve (u<número>.<cuenta>@usuario.
// sumied.app, el patrón de Folvy con sus trabajadores, manage-employee) y su fila en user_profiles (rol, activo) y en
// conta_usuario (lo de ERP10). Entra con su número o su nombre y su clave (conta-entrar).
//
// Acciones (POST, JSON, siempre con account_id):
//   crear     { account_id, nombre, apellidos?, nif?, correo?, categoria?, cargo?, area?, caduca_el?, notas_agenda?, rol? }
//             → { usuario, clave_temporal }   (la clave se enseña UNA vez; la cambia el usuario al entrar)
//   guardar   { account_id, id, …los mismos campos }  → { usuario }
//   clave     { account_id, id }               → { clave_temporal }  (clave nueva; al entrar la cambia)
//   enlace    { account_id, id }               → { url, caduca_at }  (primera entrada, un uso, 48 h)
//   baja      { account_id, id, fecha? }       → { usuario }  (no entra desde esa fecha; no se borra nada)
//   alta      { account_id, id }               → { usuario }  (vuelve a entrar)
// Nunca toca a un usuario que no sea de esa cuenta. Nadie se da de baja ni se quita el rol de administrador a sí mismo.
// ============================================================

import { createClient } from '@supabase/supabase-js';
import { corsHeaders } from '../_shared/cors.ts';
import { HORAS_ENLACE, claveTemporal, correoInterno, hoyMadrid, urlDelDespacho } from '../_shared/despacho.ts';

const ROLES = new Set(['worker', 'manager', 'admin']);
const CAMPOS = ['nombre', 'apellidos', 'nif', 'correo', 'categoria', 'cargo', 'area', 'caduca_el', 'notas_agenda'] as const;

type Admin = ReturnType<typeof createClient>;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Sin sesión.' });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return json(400, { error: 'Petición mal formada.' });
  const cuenta = String(b.account_id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(cuenta)) return json(400, { error: 'Falta el despacho.' });

  const admin = createClient(url, servicio, { auth: { persistSession: false } });
  const comoEl = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: quien } = await admin.auth.getUser(token);
  if (!quien?.user) return json(401, { error: 'Sin sesión.' });
  const { data: esAdmin, error: ae } = await comoEl.rpc('current_user_es_admin_de', { p_account: cuenta });
  if (ae) return json(500, { error: 'No se ha podido comprobar tu permiso.' });
  if (esAdmin !== true) return json(403, { error: 'Los usuarios los da de alta el administrador del despacho.' });
  // Permisos (05/12): con «Control de accesos», además, modificar en Administración (sin fila, como hoy).
  // Si no se puede saber (error o respuesta rara), NO: es mejor negar de más.
  const { data: mio, error: me } = await comoEl.rpc('conta_acceso_mio');
  const m = mio as { libre?: boolean; modulos?: Record<string, number>; apartados?: Record<string, number> } | null;
  if (me || !m || typeof m.libre !== 'boolean') return json(500, { error: 'No se ha podido comprobar tu permiso.' });
  if (m.libre === false && (m.apartados?.['administracion.usuarios'] ?? m.modulos?.administracion ?? 0) < 2) {
    return json(403, { error: 'No tienes permiso para esto. Pídeselo al administrador de tu despacho.' });
  }
  const actor = { id: quien.user.id, nombre: String(quien.user.user_metadata?.display_name ?? quien.user.email ?? 'el administrador') };

  try {
    switch (b.accion) {
      case 'crear': return await crear(admin, cuenta, b, actor);
      case 'guardar': return await guardar(admin, cuenta, b, actor);
      case 'clave': return await clave(admin, cuenta, String(b.id ?? ''), actor);
      case 'enlace': return await enlace(admin, cuenta, String(b.id ?? ''), actor);
      case 'baja': return await baja(admin, cuenta, String(b.id ?? ''), b.fecha ? String(b.fecha) : null, actor);
      case 'alta': return await alta(admin, cuenta, String(b.id ?? ''), actor);
      default: return json(400, { error: 'Acción desconocida.' });
    }
  } catch (e) {
    console.error('[conta-usuarios]', e instanceof Error ? e.message : e);
    return json(500, { error: 'No se ha podido guardar. Vuelve a intentarlo.' });
  }
});

interface Fila { id: string; account_id: string; numero: number; user_id: string; nombre: string; baja_el: string | null }

function limpiar(b: Record<string, unknown>): { campos: Record<string, unknown>; fallo: string | null } {
  const c: Record<string, unknown> = {};
  for (const k of CAMPOS) {
    if (!(k in b)) continue;
    const v = b[k];
    if (k === 'notas_agenda') { c[k] = v === true; continue; }
    const t = v === null || v === undefined ? '' : String(v).trim();
    c[k] = t === '' ? null : t;
  }
  if ('nombre' in c && (!c.nombre || String(c.nombre).length > 80)) return { campos: c, fallo: 'Escribe el nombre (hasta 80 letras).' };
  if (c.correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(c.correo))) return { campos: c, fallo: 'El correo no es válido.' };
  if (c.caduca_el && !/^\d{4}-\d{2}-\d{2}$/.test(String(c.caduca_el))) return { campos: c, fallo: 'La caducidad tiene que ser una fecha.' };
  if (c.correo) c.correo = String(c.correo).toLowerCase();
  if (c.nif) c.nif = String(c.nif).toUpperCase().replace(/[\s.-]/g, '');
  return { campos: c, fallo: null };
}

async function crear(admin: Admin, cuenta: string, b: Record<string, unknown>, actor: { id: string; nombre: string }): Promise<Response> {
  const { campos, fallo } = limpiar(b);
  if (fallo) return json(400, { error: fallo });
  if (!campos.nombre) return json(400, { error: 'Escribe el nombre.' });
  const rol = ROLES.has(String(b.rol ?? '')) ? String(b.rol) : 'worker';
  // El número siguiente del despacho (1, 2, 3…). Si dos administradores dan de alta a la vez, el segundo reintenta.
  for (let intento = 0; intento < 3; intento++) {
    const { data: ult } = await admin.from('conta_usuario').select('numero').eq('account_id', cuenta).order('numero', { ascending: false }).limit(1);
    const numero = (((ult ?? []) as { numero: number }[])[0]?.numero ?? 0) + 1;
    const clave = claveTemporal((n) => crypto.getRandomValues(new Uint8Array(n)));
    const { data: nuevo, error: ce } = await admin.auth.admin.createUser({
      email: correoInterno(cuenta, numero), password: clave, email_confirm: true,
      user_metadata: { display_name: [campos.nombre, campos.apellidos].filter(Boolean).join(' '), despacho_numero: numero },
    });
    if (ce || !nuevo?.user) {
      if (/already|registered|exists/i.test(ce?.message ?? '')) continue;
      console.error('[conta-usuarios] createUser', ce?.message);
      return json(500, { error: 'No se ha podido crear el usuario.' });
    }
    const userId = nuevo.user.id;
    const { error: pe } = await admin.from('user_profiles').insert({
      user_id: userId, account_id: cuenta, role: rol, active: true,
      display_name: [campos.nombre, campos.apellidos].filter(Boolean).join(' '),
      welcome_completed_at: null, terms_accepted_at: null,
    });
    if (pe) { await admin.auth.admin.deleteUser(userId); console.error('[conta-usuarios] perfil', pe.code); return json(500, { error: 'No se ha podido dar acceso al usuario.' }); }
    const { data: fila, error: fe } = await admin.from('conta_usuario').insert({
      ...campos, account_id: cuenta, numero, user_id: userId, clave_temporal: true, creado_por: actor.id, creado_por_nombre: actor.nombre,
    }).select('*').single();
    if (fe) {
      await admin.from('user_profiles').delete().eq('user_id', userId).eq('account_id', cuenta);
      await admin.auth.admin.deleteUser(userId);
      if (fe.code === '23505') continue;
      console.error('[conta-usuarios] fila', fe.code);
      return json(500, { error: 'No se ha podido guardar el usuario.' });
    }
    await alInforme(admin, cuenta, actor.id, userId, 'usuario_alta', { numero, rol });
    return json(200, { usuario: { ...fila, rol }, clave_temporal: clave, texto: `Usuario ${numero} dado de alta. Dale su número y esta clave: la cambiará al entrar.` });
  }
  return json(409, { error: 'Otro administrador está dando de alta a la vez. Vuelve a pulsar.' });
}

// Permisos (05/12) · El informe de accesos: cada alta, cambio, clave, enlace, baja y alta otra vez (sin claves ni enlaces).
async function alInforme(admin: Admin, cuenta: string, actor: string, sujeto: string, operacion: string, detalle: Record<string, unknown>): Promise<void> {
  const { error } = await admin.rpc('conta_acceso_apuntar', { p_account_id: cuenta, p_actor: actor, p_sujeto: sujeto, p_operacion: operacion, p_detalle: detalle });
  if (error) console.error('[conta-usuarios] informe', error.message);
}

async function suFila(admin: Admin, cuenta: string, id: string): Promise<Fila | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await admin.from('conta_usuario').select('id, account_id, numero, user_id, nombre, baja_el').eq('id', id).eq('account_id', cuenta).maybeSingle();
  return (data as Fila | null) ?? null;
}

async function guardar(admin: Admin, cuenta: string, b: Record<string, unknown>, actor: { id: string; nombre: string }): Promise<Response> {
  const f = await suFila(admin, cuenta, String(b.id ?? ''));
  if (!f) return json(404, { error: 'Ese usuario no es de tu despacho.' });
  const { campos, fallo } = limpiar(b);
  if (fallo) return json(400, { error: fallo });
  const { data, error } = await admin.from('conta_usuario').update({ ...campos, actualizado_at: new Date().toISOString() }).eq('id', f.id).select('*').single();
  if (error) return json(500, { error: 'No se ha podido guardar.' });
  if (b.rol !== undefined) {
    const rol = String(b.rol);
    if (!ROLES.has(rol)) return json(400, { error: 'Rol desconocido.' });
    if (f.user_id === actor.id && rol !== 'admin') return json(400, { error: 'No puedes quitarte a ti mismo el permiso de administrador.' });
    // El de antes, para dejarlo como estaba si el perfil no se puede poner a la par.
    const { data: antes, error: ar } = await admin.from('user_profiles').select('role').eq('user_id', f.user_id).eq('account_id', cuenta).maybeSingle();
    if (ar) { console.error('[conta-usuarios] rol de antes', ar.code); return json(500, { error: 'No se ha podido cambiar el rol.' }); }
    const { error: re } = await admin.from('user_profiles').update({ role: rol, updated_at: new Date().toISOString() }).eq('user_id', f.user_id).eq('account_id', cuenta);
    if (re) { console.error('[conta-usuarios] rol', re.code); return json(500, { error: 'No se ha podido cambiar el rol.' }); }
    // Permisos (05/12): papel y perfil a la par (admin ⇒ Administrador; deja de serlo ⇒ fuera su fila de Administrador).
    // Si falla, el papel vuelve a como estaba y se dice: nunca un papel y unos permisos que no casan (segunda revisión).
    const { error: pe } = await admin.rpc('conta_acceso_rol_cambiado', { p_account_id: cuenta, p_user_id: f.user_id, p_rol: rol, p_actor: actor.id });
    if (pe) {
      console.error('[conta-usuarios] perfil por rol', pe.message);
      const previo = (antes as { role: string } | null)?.role;
      if (previo) {
        const { error: ve } = await admin.from('user_profiles').update({ role: previo, updated_at: new Date().toISOString() }).eq('user_id', f.user_id).eq('account_id', cuenta);
        if (ve) console.error('[conta-usuarios] rol, volver', ve.code);
      }
      return json(500, { error: 'No se ha podido cambiar el rol: sus permisos no se han podido poner a la par. Se queda como estaba; vuelve a intentarlo.' });
    }
  }
  if ('nombre' in campos || 'apellidos' in campos) {
    const nombre = [data.nombre, data.apellidos].filter(Boolean).join(' ');
    await admin.from('user_profiles').update({ display_name: nombre }).eq('user_id', f.user_id).eq('account_id', cuenta);
  }
  await alInforme(admin, cuenta, actor.id, f.user_id, 'usuario_guardado', { numero: f.numero, ...(b.rol !== undefined ? { rol: String(b.rol) } : {}) });
  return json(200, { usuario: data, texto: 'Guardado.' });
}

async function clave(admin: Admin, cuenta: string, id: string, actor: { id: string }): Promise<Response> {
  const f = await suFila(admin, cuenta, id);
  if (!f) return json(404, { error: 'Ese usuario no es de tu despacho.' });
  const nueva = claveTemporal((n) => crypto.getRandomValues(new Uint8Array(n)));
  const { error } = await admin.auth.admin.updateUserById(f.user_id, { password: nueva });
  if (error) return json(500, { error: 'No se ha podido poner la clave.' });
  await admin.from('conta_usuario').update({ clave_temporal: true, actualizado_at: new Date().toISOString() }).eq('id', f.id);
  // Al entrar con ella, la cambia (la bienvenida otra vez).
  await admin.from('user_profiles').update({ welcome_completed_at: null, terms_accepted_at: null }).eq('user_id', f.user_id).eq('account_id', cuenta);
  await alInforme(admin, cuenta, actor.id, f.user_id, 'clave_nueva', { numero: f.numero });
  return json(200, { clave_temporal: nueva, texto: `Clave nueva para el usuario ${f.numero}. La cambiará al entrar.` });
}

async function enlace(admin: Admin, cuenta: string, id: string, actor: { id: string }): Promise<Response> {
  const f = await suFila(admin, cuenta, id);
  if (!f) return json(404, { error: 'Ese usuario no es de tu despacho.' });
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const codigo = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sal = Deno.env.get('ENTRADA_HUELLA_SAL') ?? Deno.env.get('SUPABASE_URL') ?? '';
  const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${sal}|enlace|${codigo}`))))
    .map((x) => x.toString(16).padStart(2, '0')).join('');
  const caduca = new Date(Date.now() + HORAS_ENLACE * 3600_000).toISOString();
  // Un enlace nuevo deja sin valor los anteriores de ese usuario.
  await admin.from('conta_entrada_enlace').update({ usado_at: new Date().toISOString() }).eq('usuario_id', f.id).is('usado_at', null);
  const { error } = await admin.from('conta_entrada_enlace').insert({ account_id: cuenta, usuario_id: f.id, codigo_huella: h, caduca_at: caduca, creado_por: actor.id });
  if (error) return json(500, { error: 'No se ha podido crear el enlace.' });
  const { data: a } = await admin.from('accounts').select('despacho_direccion').eq('id', cuenta).maybeSingle();
  const dir = (a as { despacho_direccion: string | null } | null)?.despacho_direccion ?? null;
  const base = dir ? urlDelDespacho(dir) : (Deno.env.get('APP_BASE_URL_SUMIED') ?? 'https://app.sumied.com');
  await alInforme(admin, cuenta, actor.id, f.user_id, 'enlace_primera_entrada', { numero: f.numero });
  return json(200, { url: `${base}/entrar?e=${codigo}`, caduca_at: caduca, texto: `Enlace de primera entrada del usuario ${f.numero}: vale una vez y 48 horas.` });
}

async function baja(admin: Admin, cuenta: string, id: string, fecha: string | null, actor: { id: string }): Promise<Response> {
  const f = await suFila(admin, cuenta, id);
  if (!f) return json(404, { error: 'Ese usuario no es de tu despacho.' });
  if (f.user_id === actor.id) return json(400, { error: 'No puedes darte de baja a ti mismo.' });
  const dia = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : hoyMadrid();
  const { data, error } = await admin.from('conta_usuario').update({ baja_el: dia, actualizado_at: new Date().toISOString() }).eq('id', f.id).select('*').single();
  if (error) return json(500, { error: 'No se ha podido dar de baja.' });
  if (dia <= hoyMadrid()) {
    await admin.from('user_profiles').update({ active: false, updated_at: new Date().toISOString() }).eq('user_id', f.user_id).eq('account_id', cuenta);
    await admin.auth.admin.signOut(f.user_id, 'global').catch(() => undefined);
  }
  await alInforme(admin, cuenta, actor.id, f.user_id, 'usuario_baja', { numero: f.numero, desde: dia });
  return json(200, { usuario: data, texto: `Usuario ${f.numero} de baja desde el ${dia.split('-').reverse().join('/')}. No se borra nada de lo que hizo.` });
}

async function alta(admin: Admin, cuenta: string, id: string, actor: { id: string }): Promise<Response> {
  const f = await suFila(admin, cuenta, id);
  if (!f) return json(404, { error: 'Ese usuario no es de tu despacho.' });
  const { data, error } = await admin.from('conta_usuario').update({ baja_el: null, actualizado_at: new Date().toISOString() }).eq('id', f.id).select('*').single();
  if (error) return json(500, { error: 'No se ha podido dar de alta.' });
  await admin.from('user_profiles').update({ active: true, updated_at: new Date().toISOString() }).eq('user_id', f.user_id).eq('account_id', cuenta);
  await alInforme(admin, cuenta, actor.id, f.user_id, 'usuario_vuelve', { numero: f.numero });
  return json(200, { usuario: data, texto: `Usuario ${f.numero} de alta otra vez.` });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
