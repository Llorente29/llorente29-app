// ============================================================
// Edge Function: conta-entrar  (Usuarios y entrada, como ERP10)
//
// Julio, 05/12: «un usuario, su clave y a funcionar». La entrada de un despacho (<dirección>.sumied.com) con el número
// o el nombre del usuario y su clave, el enlace o QR de primera entrada y «¿No sabes tu despacho?».
//
// verify_jwt = false: quien llama aún no tiene sesión. Su frontera:
//   · el despacho sale de su dirección (accounts.despacho_direccion); el usuario se busca SOLO dentro de ese despacho;
//   · siempre el mismo mensaje si no entra («Usuario o clave no válidos.»), exista o no el usuario, y una espera mínima
//     igual para todos (el reloj no dice lo que el texto calla);
//   · bloqueo: 5 fallos de un usuario o 20 de una conexión en 15 minutos paran 15 minutos (conta_entrada_intento, sin
//     la clave ni la IP: sus huellas);
//   · la clave la comprueba Supabase (signInWithPassword con el correo interno del usuario, que nadie ve);
//   · el enlace de primera entrada vale una vez y 48 horas (solo se guarda su huella).
//
// Acciones (POST, JSON):
//   { accion: 'entrar', direccion, usuario, clave }      → { ok, sesion?, debe_cambiar?, numero?, nombre?, despacho?, mensaje? }
//   { accion: 'enlace', codigo }                         → igual, con debe_cambiar
//   { accion: 'despacho', direccion }                    → { despacho: { direccion, nombre } | null }
//   { accion: 'olvide_despacho', correo }                → siempre el mismo mensaje; si hay usuarios con ese correo, les llega
// ============================================================

import { createClient } from '@supabase/supabase-js';
import { corsHeaders } from '../_shared/cors.ts';
import { MARCAS } from '../_shared/marcas.ts';
import {
  FALLOS_POR_CONEXION, FALLOS_POR_USUARIO, MENSAJE_NO_ENTRA, MENSAJE_PARADO, correoInterno, hoyMadrid, leerUsuario,
  normalizarDireccion, normalizarNombre, paradoHasta, puedeEntrar, urlDelDespacho, type Intento,
} from '../_shared/despacho.ts';

const ESPERA_MINIMA_MS = 700;
const SIEMPRE_DESPACHO = { ok: true, mensaje: 'Si ese correo tiene usuario en algún despacho, le llegará en unos minutos dónde entrar.' };

type Admin = ReturnType<typeof createClient>;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const empieza = Date.now();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const url = Deno.env.get('SUPABASE_URL')!;
  const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const admin = createClient(url, servicio, { auth: { persistSession: false } });
  try {
    switch (b.accion) {
      case 'despacho': return json(200, { despacho: await despachoDe(admin, String(b.direccion ?? '')) });
      case 'entrar': return await conEspera(empieza, await entrar(admin, url, anon, b, conexionDe(req)));
      case 'enlace': return await conEspera(empieza, await enlace(admin, url, anon, String(b.codigo ?? ''), conexionDe(req)));
      case 'olvide_despacho': return await conEspera(empieza, await olvideDespacho(admin, url, servicio, anon, String(b.correo ?? ''), conexionDe(req)));
      default: return json(400, { error: 'Acción desconocida.' });
    }
  } catch (e) {
    console.error('[conta-entrar]', e instanceof Error ? e.message : e);
    return await conEspera(empieza, json(200, { ok: false, mensaje: 'No se ha podido entrar. Vuelve a intentarlo en unos segundos.' }));
  }
});

async function despachoDe(admin: Admin, direccion: string): Promise<{ id: string; direccion: string; nombre: string } | null> {
  const d = normalizarDireccion(direccion);
  if (!d) return null;
  const { data } = await admin.from('accounts').select('id, name, legal_name, despacho_direccion, status, deleted_at, archived_at')
    .eq('despacho_direccion', d).maybeSingle();
  const a = data as { id: string; name: string | null; legal_name: string | null; despacho_direccion: string; status: string | null; deleted_at: string | null; archived_at: string | null } | null;
  if (!a || a.deleted_at || a.archived_at || a.status === 'suspended') return null;
  return { id: a.id, direccion: a.despacho_direccion, nombre: (a.name ?? '').trim() || (a.legal_name ?? '') };
}

interface FilaUsuario { id: string; account_id: string; numero: number; nombre: string; user_id: string; clave_temporal: boolean; baja_el: string | null; caduca_el: string | null }

async function entrar(admin: Admin, url: string, anon: string, b: Record<string, unknown>, conexion: string | null): Promise<Response> {
  const usuario = leerUsuario(String(b.usuario ?? ''));
  const clave = String(b.clave ?? '');
  const despacho = await despachoDe(admin, String(b.direccion ?? ''));
  const conexionH = conexion ? await huella(`conexion|${conexion}`) : null;
  const usuarioH = await huella(`${despacho?.id ?? '-'}|${'numero' in (usuario ?? {}) ? `n${(usuario as { numero: number }).numero}` : `m${(usuario as { nombre?: string } | null)?.nombre ?? ''}`}`);

  // El bloqueo, antes de mirar nada más.
  if (await parado(admin, despacho?.id ?? null, usuarioH, conexionH)) {
    await apuntar(admin, despacho?.id ?? null, usuarioH, conexionH, false, 'parado');
    return json(200, { ok: false, mensaje: MENSAJE_PARADO });
  }
  if (!despacho || !usuario || !clave) {
    await apuntar(admin, despacho?.id ?? null, usuarioH, conexionH, false, !despacho ? 'sin_despacho' : 'incompleto');
    return json(200, { ok: false, mensaje: MENSAJE_NO_ENTRA });
  }
  const fila = await buscarUsuario(admin, despacho.id, usuario);
  if (!fila) {
    await apuntar(admin, despacho.id, usuarioH, conexionH, false, 'no_existe');
    return json(200, { ok: false, mensaje: MENSAJE_NO_ENTRA });
  }
  const cliente = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s, error } = await cliente.auth.signInWithPassword({ email: correoInterno(despacho.id, fila.numero), password: clave });
  if (error || !s?.session) {
    await apuntar(admin, despacho.id, usuarioH, conexionH, false, 'clave');
    await alInforme(admin, fila, false, 'usuario', 'clave');
    return json(200, { ok: false, mensaje: MENSAJE_NO_ENTRA });
  }
  // Ha demostrado quién es: ya se le puede decir por qué no entra.
  if (!puedeEntrar(fila, hoyMadrid())) {
    await cliente.auth.signOut().catch(() => undefined);
    await apuntar(admin, despacho.id, usuarioH, conexionH, false, 'baja');
    await alInforme(admin, fila, false, 'usuario', 'baja');
    return json(200, { ok: false, mensaje: 'Tu usuario está de baja o ha caducado. Habla con el administrador de tu despacho.' });
  }
  await apuntar(admin, despacho.id, usuarioH, conexionH, true, 'ok');
  await alInforme(admin, fila, true, 'usuario');
  return json(200, {
    ok: true,
    sesion: { access_token: s.session.access_token, refresh_token: s.session.refresh_token },
    debe_cambiar: fila.clave_temporal,
    numero: fila.numero, nombre: fila.nombre,
    despacho: { direccion: despacho.direccion, nombre: despacho.nombre },
  });
}

// Permisos (05/12) · El informe de accesos: las entradas de un usuario conocido, en security_audit_log (como las de
// correo). Sin la clave, sin el correo interno y sin la conexión. Si no se puede apuntar, la entrada sigue.
async function alInforme(admin: Admin, fila: FilaUsuario, ok: boolean, via: 'usuario' | 'enlace', motivo?: string): Promise<void> {
  const { error } = await admin.from('security_audit_log').insert({
    actor_user_id: fila.user_id, target_user_id: fila.user_id, action: ok ? 'login_success' : 'login_failed',
    details: { via, account_id: fila.account_id, numero: fila.numero, ...(motivo ? { motivo } : {}) },
  });
  if (error) console.error('[conta-entrar] informe', error.message);
}

async function buscarUsuario(admin: Admin, cuenta: string, u: { numero: number } | { nombre: string }): Promise<FilaUsuario | null> {
  const cols = 'id, account_id, numero, nombre, user_id, clave_temporal, baja_el, caduca_el';
  if ('numero' in u) {
    const { data } = await admin.from('conta_usuario').select(cols).eq('account_id', cuenta).eq('numero', u.numero).maybeSingle();
    return (data as FilaUsuario | null) ?? null;
  }
  // Por nombre: solo si hay uno con ese nombre en el despacho (con dos iguales, que use su número).
  const { data } = await admin.from('conta_usuario').select(cols).eq('account_id', cuenta).limit(500);
  const iguales = ((data ?? []) as FilaUsuario[]).filter((f) => normalizarNombre(f.nombre) === u.nombre);
  return iguales.length === 1 ? iguales[0] : null;
}

async function enlace(admin: Admin, url: string, anon: string, codigo: string, conexion: string | null): Promise<Response> {
  const conexionH = conexion ? await huella(`conexion|${conexion}`) : null;
  const caducado = { ok: false, mensaje: 'Este enlace ya no vale: ya se usó o han pasado 48 horas. Pide otro a tu administrador.' };
  if (await parado(admin, null, null, conexionH)) return json(200, { ok: false, mensaje: MENSAJE_PARADO });
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(codigo)) { await apuntar(admin, null, null, conexionH, false, 'enlace_mal'); return json(200, caducado); }
  const h = await huella(`enlace|${codigo}`);
  // Se gasta en el mismo paso en que se lee: dos pestañas a la vez no entran dos veces.
  const { data: gastado } = await admin.from('conta_entrada_enlace').update({ usado_at: new Date().toISOString() })
    .eq('codigo_huella', h).is('usado_at', null).gt('caduca_at', new Date().toISOString()).select('account_id, usuario_id').maybeSingle();
  const e = gastado as { account_id: string; usuario_id: string } | null;
  if (!e) { await apuntar(admin, null, null, conexionH, false, 'enlace_caducado'); return json(200, caducado); }
  const { data: f } = await admin.from('conta_usuario').select('id, account_id, numero, nombre, user_id, clave_temporal, baja_el, caduca_el')
    .eq('id', e.usuario_id).eq('account_id', e.account_id).maybeSingle();
  const fila = f as FilaUsuario | null;
  if (!fila || !puedeEntrar(fila, hoyMadrid())) return json(200, { ok: false, mensaje: 'Tu usuario está de baja o ha caducado. Habla con el administrador de tu despacho.' });
  const { data: link, error: le } = await admin.auth.admin.generateLink({ type: 'magiclink', email: correoInterno(fila.account_id, fila.numero) });
  if (le || !link?.properties?.hashed_token) { console.error('[conta-entrar] enlace', le?.message); return json(200, { ok: false, mensaje: 'No se ha podido entrar. Vuelve a intentarlo.' }); }
  const cliente = createClient(url, anon, { auth: { persistSession: false } });
  const { data: s, error: ve } = await cliente.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' });
  if (ve || !s?.session) { console.error('[conta-entrar] verificar', ve?.message); return json(200, { ok: false, mensaje: 'No se ha podido entrar. Vuelve a intentarlo.' }); }
  const { data: a } = await admin.from('accounts').select('name, legal_name, despacho_direccion').eq('id', fila.account_id).maybeSingle();
  const cuenta = a as { name: string | null; legal_name: string | null; despacho_direccion: string | null } | null;
  await apuntar(admin, fila.account_id, null, conexionH, true, 'enlace');
  await alInforme(admin, fila, true, 'enlace');
  return json(200, {
    ok: true,
    sesion: { access_token: s.session.access_token, refresh_token: s.session.refresh_token },
    debe_cambiar: true,
    numero: fila.numero, nombre: fila.nombre,
    despacho: cuenta?.despacho_direccion ? { direccion: cuenta.despacho_direccion, nombre: (cuenta.name ?? '').trim() || (cuenta.legal_name ?? '') } : null,
  });
}

async function olvideDespacho(admin: Admin, url: string, servicio: string, anon: string, correo: string, conexion: string | null): Promise<Response> {
  const c = correo.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return json(200, { ok: false, mensaje: 'Escribe un correo válido.' });
  const conexionH = conexion ? await huella(`conexion|${conexion}`) : null;
  const correoH = await huella(`correo|${c}`);
  // Como mucho 3 por hora por correo y 20 por conexión: se apunta siempre y la respuesta es la misma.
  const desde = new Date(Date.now() - 60 * 60_000).toISOString();
  const [{ count: porCorreo }, { count: porConexion }] = await Promise.all([
    admin.from('conta_entrada_intento').select('id', { count: 'exact', head: true }).eq('usuario_huella', correoH).gte('at', desde),
    conexionH ? admin.from('conta_entrada_intento').select('id', { count: 'exact', head: true }).eq('conexion_huella', conexionH).gte('at', desde) : Promise.resolve({ count: 0 }),
  ]);
  await apuntar(admin, null, correoH, conexionH, true, 'olvide_despacho');
  if ((porCorreo ?? 0) >= 3 || (porConexion ?? 0) >= FALLOS_POR_CONEXION) return json(200, SIEMPRE_DESPACHO);
  const { data } = await admin.from('conta_usuario').select('numero, account_id, baja_el, caduca_el, accounts(name, legal_name, despacho_direccion)')
    .ilike('correo', c).limit(20);
  const hoy = hoyMadrid();
  const despachos = ((data ?? []) as { numero: number; baja_el: string | null; caduca_el: string | null; accounts: { name: string | null; legal_name: string | null; despacho_direccion: string | null } | null }[])
    .filter((f) => f.accounts?.despacho_direccion && puedeEntrar(f, hoy))
    .map((f) => ({ nombre: (f.accounts!.name ?? '').trim() || (f.accounts!.legal_name ?? ''), url: urlDelDespacho(f.accounts!.despacho_direccion!), numero: f.numero }));
  if (despachos.length) await enSegundoPlano(enviar(url, servicio, anon, c, despachos));
  return json(200, SIEMPRE_DESPACHO);
}

async function enviar(url: string, servicio: string, anon: string, correo: string, despachos: { nombre: string; url: string; numero: number }[]): Promise<void> {
  try {
    const r = await fetch(`${url}/functions/v1/send-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anon}`, 'x-internal-key': servicio },
      body: JSON.stringify({ to: correo, template: 'despachos_conta', marca: MARCAS.sumied.id, data: { despachos } }),
    });
    if (!r.ok) console.error('[conta-entrar] send-email', r.status);
  } catch (e) { console.error('[conta-entrar] envío', e instanceof Error ? e.message : e); }
}

// ── Bloqueo ───────────────────────────────────────────────────────────────────────────────────────────────────────────

async function parado(admin: Admin, cuenta: string | null, usuarioH: string | null, conexionH: string | null): Promise<boolean> {
  const ahora = new Date();
  const desde = new Date(ahora.getTime() - 30 * 60_000).toISOString();
  if (cuenta && usuarioH) {
    const { data } = await admin.from('conta_entrada_intento').select('ok, at').eq('account_id', cuenta).eq('usuario_huella', usuarioH).gte('at', desde).limit(200);
    if (paradoHasta((data ?? []) as Intento[], FALLOS_POR_USUARIO, ahora)) return true;
  }
  if (conexionH) {
    const { data } = await admin.from('conta_entrada_intento').select('ok, at').eq('conexion_huella', conexionH).eq('ok', false).gte('at', desde).limit(500);
    if (paradoHasta((data ?? []) as Intento[], FALLOS_POR_CONEXION, ahora)) return true;
  }
  return false;
}

async function apuntar(admin: Admin, cuenta: string | null, usuarioH: string | null, conexionH: string | null, ok: boolean, motivo: string): Promise<void> {
  const { error } = await admin.from('conta_entrada_intento').insert({ account_id: cuenta, usuario_huella: usuarioH, conexion_huella: conexionH, ok, motivo });
  if (error) console.error('[conta-entrar] apuntar', error.message);
}

// ── Utilidades ────────────────────────────────────────────────────────────────────────────────────────────────────────

async function huella(texto: string): Promise<string> {
  const sal = Deno.env.get('ENTRADA_HUELLA_SAL') ?? Deno.env.get('SUPABASE_URL') ?? '';
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${sal}|${texto}`));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

function conexionDe(req: Request): string | null {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || (req.headers.get('x-real-ip') ?? '').trim();
  return ip || null;
}

async function conEspera(empieza: number, r: Response): Promise<Response> {
  const falta = ESPERA_MINIMA_MS - (Date.now() - empieza);
  if (falta > 0) await new Promise((res) => setTimeout(res, falta));
  return r;
}

function enSegundoPlano(p: Promise<void>): Promise<void> | void {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt?.waitUntil) { rt.waitUntil(p); return; }
  return p;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
