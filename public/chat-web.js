// public/chat-web.js · CHW1 · El globo del chat en la web del despacho. Se pega así:
//   <script src="https://app.sumied.com/chat-web.js" data-chat="…" async></script>
// Pone un botón abajo a la derecha y, detrás, la página chat.html en un marco: ni lee ni toca nada de la web en la que está.
(function () {
  var guion = document.currentScript, clave = guion && guion.getAttribute('data-chat')
  if (!clave || !/^[0-9a-f]{32}$/.test(clave) || window.__sumiedChat) return
  window.__sumiedChat = true
  var origen = new URL(guion.src).origin, abierto = false, nuevos = 0, zindex = 2147483000
  var ICONO = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  var HABLA = ICONO + '<path d="M21 12a8 8 0 0 1-8 8H4l2.2-2.9A8 8 0 1 1 21 12z"/></svg>', CIERRA = ICONO + '<path d="M6 9l6 6 6-6"/></svg>'

  function montar() {
    var caja = document.createElement('div'), raiz = caja.attachShadow ? caja.attachShadow({ mode: 'open' }) : caja
    var estilo = document.createElement('style'), boton = document.createElement('button'), cuenta = document.createElement('span'), marco = document.createElement('iframe')
    estilo.textContent = '.b{position:fixed;right:20px;bottom:20px;z-index:' + (zindex + 1) + ';width:56px;height:56px;padding:0;border:0;border-radius:50%;cursor:pointer;color:#fff;background:#172443;display:grid;place-items:center;box-shadow:0 6px 20px rgba(16,24,40,.28)}'
      + '.b:focus-visible{outline:3px solid #fff;box-shadow:0 0 0 6px #1F5FD1}.n{position:fixed;right:16px;bottom:62px;z-index:' + (zindex + 2) + ';min-width:20px;height:20px;padding:0 6px;box-sizing:border-box;border-radius:10px;background:#B42318;color:#fff;font:600 12px/20px system-ui,sans-serif;text-align:center;pointer-events:none}'
      + '.m{position:fixed;right:20px;bottom:88px;z-index:' + zindex + ';width:376px;height:min(600px,calc(100vh - 108px));border:0;border-radius:16px;background:#fff;box-shadow:0 12px 40px rgba(16,24,40,.26);color-scheme:light}'
      + '[hidden]{display:none!important}@media (max-width:480px){.m{inset:0;width:100%;height:100%;border-radius:0;z-index:' + (zindex + 3) + '}}'
    boton.className = 'b'; boton.type = 'button'; boton.hidden = true; cuenta.className = 'n'; cuenta.hidden = true
    // Escondido con visibility, no con display:none: así carga y avisa de si el chat está encendido.
    marco.className = 'm'; marco.title = 'Chat'; marco.style.visibility = 'hidden'; marco.style.pointerEvents = 'none'
    marco.src = origen + '/chat.html?t=' + clave + '&p=' + encodeURIComponent((location.origin + location.pathname).slice(0, 500))
    raiz.appendChild(estilo); raiz.appendChild(marco); raiz.appendChild(boton); raiz.appendChild(cuenta)
    document.body.appendChild(caja)

    function pintar() {
      marco.style.visibility = abierto ? 'visible' : 'hidden'; marco.style.pointerEvents = abierto ? 'auto' : 'none'
      if (abierto) { marco.removeAttribute('tabindex'); marco.removeAttribute('aria-hidden') } else { marco.tabIndex = -1; marco.setAttribute('aria-hidden', 'true') }
      boton.innerHTML = abierto ? CIERRA : HABLA
      boton.setAttribute('aria-expanded', String(abierto))
      boton.setAttribute('aria-label', abierto ? 'Cerrar el chat' : nuevos ? 'Abrir el chat, ' + (nuevos === 1 ? '1 mensaje nuevo' : nuevos + ' mensajes nuevos') : 'Abrir el chat')
      cuenta.hidden = abierto || !nuevos; cuenta.textContent = nuevos > 9 ? '9+' : String(nuevos)
    }
    function poner(x) { abierto = x; if (x) nuevos = 0; pintar(); if (x) marco.focus(); marco.contentWindow.postMessage({ sumiedChat: x ? 'abierto' : 'cerrado' }, origen); if (!x) boton.focus() }
    boton.addEventListener('click', function () { poner(!abierto) })
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && abierto) poner(false) })
    window.addEventListener('message', function (e) {
      if (e.origin !== origen || e.source !== marco.contentWindow || !e.data) return
      var que = e.data.sumiedChat
      if (que === 'listo') { if (/^#[0-9a-f]{6}$/i.test(e.data.color || '')) boton.style.background = e.data.color; boton.hidden = false; pintar() }
      if (que === 'cerrado') { caja.remove() }
      if (que === 'cerrar' && abierto) poner(false)
      if (que === 'nuevos' && !abierto) { nuevos = Number(e.data.n) || 0; pintar() }
    })
    pintar()
  }
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar)
})()
