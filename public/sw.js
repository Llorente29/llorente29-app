// public/sw.js
// Service worker de Folvy — instalable + anti-bundle-viejo.
//
// LA VERSIÓN LA PONE EL BUILD. El marcador de abajo lo sustituye
// build/folvyVersionPlugin.ts en cada `vite build`, así que este fichero cambia
// de bytes en cada despliegue y el navegador instala el SW nuevo.
//
// Antes esto era una constante a mano con un comentario que pedía «bump de
// versión». Se quedó en el 3 de julio mientras pasaban 124 commits por main:
// 124 despliegues con un sw.js idéntico y el mecanismo de renovación apagado.
// NO lo devuelvas a una cadena escrita a mano: el build falla si falta el
// marcador, y falla a propósito.
const SW_VERSION = '__FOLVY_BUILD_ID__';

// Objetivo: cumplir el requisito de Chrome/Android para que la app sea
// INSTALABLE (handler 'fetch' que llama de verdad a event.respondWith), y a la
// vez GARANTIZAR que nunca se sirve un index.html antiguo (que apuntaría a
// assets con hash viejo → marca/bundle obsoletos).
//
// NO hay caché offline a propósito: la app es de gestión en vivo (Supabase en
// tiempo real). El documento va SIEMPRE a red fresca; los estáticos con hash
// (immutables) van passthrough.

self.addEventListener('install', () => {
  // Activa de inmediato la nueva versión sin esperar a cerrar pestañas.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Purga CUALQUIER caché dejada por versiones anteriores del SW (si en algún
    // momento hubo un sw.js que cacheaba el shell, esto lo limpia de raíz para
    // los usuarios ya instalados).
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {
      // sin caches API o sin permisos → no bloquea
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return; // URL no parseable → que lo resuelva el navegador
  }

  // Solo GET del MISMO ORIGEN. Lo demás (Supabase cross-origin, POST/PUT/DELETE,
  // upgrade ws/wss) se deja pasar sin tocar → tiempo real intacto.
  if (req.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  // DOCUMENTO / NAVEGACIÓN → red fresca SIN caché HTTP. Evita servir un
  // index.html viejo que referencie assets con hash antiguo. Si la red falla,
  // se intenta un fetch normal como último recurso.
  if (req.mode === 'navigate' || req.destination === 'document') {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).catch(() => fetch(req))
    );
    return;
  }

  // Estáticos del mismo origen (JS/CSS con hash, immutables) → passthrough.
  event.respondWith(fetch(req));
});

// CRM22 · Los avisos del CRM en el móvil (push web). Llega {titulo, cuerpo, url, etiqueta} de conta-crm-push. Si
// Sumied está abierto y a la vista, no se enseña (ya lo ve en pantalla); si no, sale la notificación, y al pulsarla
// se abre (o se trae al frente) la pantalla del aviso.
// Menos en Safari y en todo el iPhone y el iPad (WebKit): allí se enseña siempre. Cada push que no enseña nada cuenta
// como silencioso y al tercero WebKit quita la suscripción: los avisos se apagarían solos.
const ES_WEBKIT = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrome|Chromium/.test(self.navigator.userAgent);

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { cuerpo: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    if (!ES_WEBKIT) {
      const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (abiertas.some((c) => c.visibilityState === 'visible' && c.focused)) return;
    }
    await self.registration.showNotification(d.titulo || 'Sumied', {
      body: d.cuerpo || '',
      tag: d.etiqueta || undefined,
      renotify: !!d.etiqueta,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: d.url || '/conta/crm' },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/conta/crm', self.location.origin).href;
  event.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of abiertas) {
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
        await c.focus();
        if ('navigate' in c) await c.navigate(url).catch(() => undefined);
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
