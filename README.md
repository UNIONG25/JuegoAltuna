# LASER TAG AR — Multijugador hasta 6 jugadores

Juego de puntería con realidad aumentada: la cámara detecta el cuerpo de tu rival (MediaPipe Pose), la pantalla dibuja las zonas de impacto y disparas con la mira central. Gana quien queda último en pie. Funciona **en red local (LAN, sin internet)** o **en línea (Supabase Realtime)**, con **práctica en solitario** como respaldo.

---

## 1. Inicio rápido en red local (recomendado)

Requisitos: [Node.js](https://nodejs.org) 18 o superior (versión LTS).

1. Haz doble clic en **`iniciar-servidor.bat`** (o ejecuta `node server.mjs` en esta carpeta).
2. La consola muestra las direcciones disponibles, por ejemplo:
   - **Este PC:** `http://localhost:8080`
   - **Móviles / otros equipos de la misma Wi-Fi:** `https://192.168.1.50:8443`
3. Abre la página en el PC y en cada móvil (hasta **6 jugadores** en la misma sala).
   - La primera vez acepta el aviso del certificado: *Configuración avanzada → Continuar*.
     El certificado es autofirmado y se genera solo en la carpeta `.cert/`; es normal que el navegador avise.
   - En el móvil, si el puerto 8443 no responde, permite **Node.js** en el firewall de Windows (red privada).
   - La cámara solo funciona en `localhost` o por **HTTPS**; por eso los móviles deben usar la URL `https://…:8443`.
4. En cada dispositivo escribe tu **nombre**, elige el mismo **código de sala** y pulsa **ENTRAR A LA PARTIDA**.
5. El primero que entra queda a la espera; la primera ronda empieza automáticamente en cuanto entra el segundo jugador.

> El servidor incluye los archivos de la IA (`vendor/mediapipe/`), así que la LAN funciona sin conexión a internet.
> Si el puerto 8080 o 8443 está ocupado, el servidor elige automáticamente los siguientes libres (+20) y lo indica en consola.

---

## 2. Modo en línea (Supabase Realtime)

Se usa el canal de *broadcast* de Supabase: **no hace falta crear tablas ni ejecutar SQL**.

1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. Copia la **Project URL** y la clave **anon / publishable** (*Project Settings → API*).
   No uses nunca la clave `service_role` en el navegador.
3. Indícalas de una de estas dos formas:
   - En la propia página: **Configurar modo online (Supabase)** → pega URL y clave → **Guardar** (se guarda solo en ese dispositivo).
   - O edita **`config.js`**:
     ```js
     window.APP_CONFIG = {
       SUPABASE_URL: 'https://tuproyecto.supabase.co',
       SUPABASE_ANON_KEY: 'tu-clave-anon-o-publishable'
     };
     ```
4. Publica **toda la carpeta** en un hosting HTTPS (GitHub Pages, Netlify, Cloudflare Pages, Vercel…). Debe incluir `index.html`, `config.js` y la carpeta `vendor/`.
5. Todos los jugadores abren la misma URL, eligen **En línea (Supabase)** (o *Automático* si no hay servidor LAN), el mismo código de sala y entran.

Con **Automático**, la página usa LAN si detecta `server.mjs`; si no, Supabase si está configurado; y si no, Práctica.

---

## 3. Cómo se juega

- **Mira:** siempre en el centro de la pantalla. Apunta la cámara al cuerpo del rival.
- **Zonas de impacto** (se dibujan sobre la imagen):
  - **Cabeza** (círculo rojo): máximo daño (100 con todas las armas).
  - **Torso** (rectángulo amarillo): daño alto.
  - **Extremidades** (círculos cian): daño reducido.
- **Objetivo:** con 3 a 6 jugadores aparece una barra de rivales; toca el nombre del rival al que quieres disparar. Si no eliges, se usa el primero vivo y cambia solo cuando ese rival cae.
- **Rondas:** todos empiezan con 100 HP. Cuando queda un solo jugador vivo, gana la ronda y suma **1 PTS**; las bajas se cuentan en **BAJAS**. La siguiente ronda empieza a los 8 s o al pulsar **SIGUIENTE RONDA**.
- **Tabla:** botón **TABLA** (o `Esc` para cerrar) con puntos, bajas y estado de todos.
- **Salir:** botón **SALIR** del panel superior. Si sale el anfitrión, los demás eligen un nuevo anfitrión automáticamente y la partida continúa.

### Armas

| Arma | Cargador | Cabeza | Torso | Extremidad | Cadencia |
|---|---|---|---|---|---|
| Pistola | 12 | 100 | 35 | 15 | rápida |
| Escopeta | 6 | 100 | 60 | 30 | media (zona de impacto más grande) |
| Sniper | 4 | 100 | 75 | 45 | lenta |

Cada arma tiene su propia munición durante la ronda. Al empezar una ronda se recarga todo. El daño real lo calcula el anfitrión a partir de la zona y el arma, no el cliente.

### Controles

- **Táctil:** botones en pantalla (arma, RECARGAR, DISPARAR, SALIR, TABLA, objetivos).
- **Teclado:** `Espacio` disparar, `R` recargar, `1` pistola, `2` escopeta, `3` sniper.

---

## 4. Práctica (1 jugador)

Elige **Práctica** (o deja *Automático* sin servidor ni Supabase). Aparece un blanco con 100 HP; al eliminarlo se regenera. Es el modo ideal para probar la cámara, la iluminación y la detección de pose.

---

## 5. Solución de problemas

| Problema | Solución |
|---|---|
| “La cámara requiere HTTPS o localhost” | En el móvil usa la URL `https://IP:8443` del servidor; en el PC `http://localhost:8080`. |
| Permiso de cámara denegado | Actívalo en los ajustes del navegador para esa página y recarga. |
| La cámara está ocupada | Cierra otras apps o pestañas que la estén usando. |
| No detecta el cuerpo | Buena luz, cuerpo completo o medio cuerpo visible, cámara estable a 2–3 m. Sin detección de pose el disparo no cuenta. |
| “La sala está llena (máximo 6 jugadores)” | Usa otro código de sala; el límite es 6 por sala. |
| “No se encontró el servidor local” | Ejecuta `iniciar-servidor.bat` y abre la página desde la URL que muestra (no abras `index.html` con doble clic). |
| El móvil no carga la URL `https://IP:8443` | Misma Wi-Fi que el PC, firewall de Windows permitiendo Node.js en red privada, y acepta el aviso del certificado. |
| “No se pudo cargar el motor de IA de pose” | En LAN usa el servidor incluido (sirve `vendor/mediapipe/`). En online, sube también la carpeta `vendor/` o permite el CDN. |
| “Falta configurar Supabase” | Añade URL y clave anon en `config.js` o en *Configurar modo online*. Revisa que no sean valores de ejemplo. |
| Se pierde la conexión un momento | La página muestra **RECONECTANDO** y vuelve sola a la sala; si el anfitrión se fue, se elige otro. |

---

## 6. Archivos del proyecto

| Archivo | Uso |
|---|---|
| `index.html` | Juego completo (interfaz, cámara, MediaPipe Pose, red, reglas). |
| `config.js` | URL y clave pública de Supabase para el modo online (opcional). |
| `server.mjs` | Servidor local: estático + HTTPS + relevo WebSocket (`/ws`, `/health`). Sin dependencias externas. |
| `iniciar-servidor.bat` | Lanzador de Windows para `server.mjs`. |
| `vendor/mediapipe/` | MediaPipe Pose (modelo *lite* y WASM) para jugar en LAN sin internet. |
| `.cert/` | Certificado HTTPS autofirmado generado automáticamente (se regenera si cambia la IP). |

### Notas técnicas

- **Anfitrión autoritativo:** el anfitrión elegido (menor identificador entre los jugadores activos; si cae, se elige otro y la época de autoridad sube) mantiene HP, puntos, bajas y estado de ronda. Los impactos se piden con `HIT_REQ` y el anfitrión los valida y difunde con `STATE`. Esto evita que las puntuaciones se desincronicen.
- **Mensajes:** `STATE`, `HOST_CLAIM`, `JOIN_ROOM`, `PING`, `HIT_REQ`, `NEXT_ROUND_REQ`, `LEAVE`, `ROOM_FULL`, `PEER_LEFT`, `PEER_JOINED`. El servidor LAN reescribe el remitente, limita a 6 por sala y aplica límite de tráfico; no reenvía mensajes al propio emisor.
- **IA:** MediaPipe Pose se carga primero desde `vendor/mediapipe/` y, si falta, desde CDN fijado (`@mediapipe/pose@0.5.1675469404`). `supabase-js` solo se descarga al entrar en modo online.
- **Depuración:** `?debug=1` expone `window.__LT__` (`snapshot()`, `injectAim('CABEZA'|'TORSO'|'EXTREMIDAD')`, `clearAim()`, `fire()`, `reload()`, `selectWeapon()`); `&nopose=1` sustituye la IA por un stub para pruebas sin cámara.
- **Opciones del servidor:** `node server.mjs --http-only`, `--http-port 8080`, `--https-port 8443`.
- **Privacidad:** el vídeo de la cámara no sale del dispositivo; solo viajan mensajes pequeños de estado del juego.
