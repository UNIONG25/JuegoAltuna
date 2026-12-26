# LASER TAG AR — Multijugador hasta 6 jugadores

Juego de puntería con realidad aumentada: la cámara detecta el cuerpo de tu rival (MediaPipe Pose), la pantalla dibuja las zonas de impacto y disparas con la mira central. Antes de disparar hay que **marcar en cámara al rival seleccionado**: solo esa persona (y con una pose humana validada) recibe el daño; otras personas u objetos no le quitan vida. Gana quien queda último en pie. Funciona **en línea (Supabase Realtime)** o **en red local (LAN, sin internet)**: el modo **Automático** elige uno u otro por sí solo. También incluye **práctica en solitario** (sin marcas).

---

## 1. Red local (LAN): jugar sin internet o forzar la red local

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
4. En cada dispositivo escribe tu **nombre**, elige **Red local / LAN** en *Conexión* y el mismo **código de sala**, y pulsa **ENTRAR A LA PARTIDA**.
   - Con *Automático* y credenciales de Supabase, la página usa internet primero (ver sección 2). Si quieres jugar por LAN aunque haya internet, selecciona **Red local / LAN**.
   - Si internet no está disponible, *Automático* también cae a la red local por sí solo.
5. El primero que entra queda a la espera; la primera ronda empieza automáticamente en cuanto entra el segundo jugador.

> El servidor incluye los archivos de la IA (`vendor/mediapipe/`), así que la LAN funciona sin conexión a internet.
> Si el puerto 8080 o 8443 está ocupado, el servidor elige automáticamente los siguientes libres (+20) y lo indica en consola.

---

## 2. Modo en línea (Supabase Realtime) y modo automático

Se usa el canal de *broadcast* de Supabase: **no hace falta crear tablas, activar extensiones ni ejecutar SQL**.

### Credenciales ya integradas

- `index.html` ya incluye las credenciales públicas del proyecto (`BUILTIN_SUPABASE`), y `config.js` tiene la URL base correcta.
- Por eso **cualquier dispositivo que abra la página se conecta automáticamente**, incluso si descarga solo `index.html`, si `config.js` no se subió o si se publica en **GitHub Pages**.
- La clave `anon`/`publishable` es pública por diseño; nunca uses la clave `service_role` en la página.
- **Importante para GitHub Pages:** debes subir/actualizar el `index.html` nuevo a tu repositorio. La copia antigua que ya está publicada no tiene las credenciales integradas ni los arreglos.

Orden de prioridad de credenciales: las guardadas en el dispositivo (Lobby → *Configurar modo online*) → `config.js` → las integradas en `index.html`.

### Qué hace el modo Automático

1. **Internet (Supabase)** si hay credenciales (ya van integradas en `index.html`).
2. Si Supabase no responde en unos segundos, **red local (LAN)** si la página se abrió desde `iniciar-servidor.bat` (o `node server.mjs`).
3. Si tampoco hay servidor local, muestra el aviso correspondiente; puedes elegir **Práctica** en *Conexión* para jugar en solitario.

Todos los jugadores de una partida deben usar el mismo transporte (todos en línea o todos en LAN). Si vas a jugar en LAN aunque haya internet, selecciona **Red local / LAN** en todos los dispositivos.

Para forzar un modo concreto elige **Red local / LAN** o **En línea (Supabase)** en *Conexión*.

### Usar otro proyecto Supabase (opcional)

1. Crea un proyecto gratuito en [supabase.com](https://supabase.com) y comprueba que no esté pausado.
2. Copia la **Project URL** (base: `https://tuproyecto.supabase.co`, sin `/rest/v1/`) y la clave **anon / publishable** (*Project Settings → API*). Si pegas una URL con `/rest/v1/`, la página la corrige sola.
3. Indícalas de una de estas formas:
   - En la propia página: **Configurar modo online (Supabase)** → pega URL y clave → **Guardar** (solo ese dispositivo).
   - Editando **`config.js`**:
     ```js
     window.APP_CONFIG = {
       SUPABASE_URL: 'https://tuproyecto.supabase.co',
       SUPABASE_ANON_KEY: 'tu-clave-anon-o-publishable'
     };
     ```
4. Publica **toda la carpeta** en un hosting HTTPS (GitHub Pages, Netlify, Cloudflare Pages, Vercel…). Debe incluir `index.html` y la carpeta `vendor/`; `config.js` es opcional porque las credenciales ya van en `index.html`.
5. Todos los jugadores abren la misma URL, dejan **Automático** (o eligen **En línea (Supabase)**), escriben el mismo código de sala y entran.

---

## 3. Cómo se juega

- **Mira:** siempre en el centro de la pantalla. Apunta la cámara al cuerpo del rival.
- **Zonas de impacto** (se dibujan sobre la imagen solo cuando delante hay una persona válida que coincide con tu objetivo):
  - **Cabeza** (círculo rojo): máximo daño (100 con todas las armas).
  - **Torso** (rectángulo amarillo): daño alto.
  - **Extremidades** (círculos cian): daño reducido.
- **Objetivo:** con 3 a 6 jugadores aparece una barra de rivales; toca el nombre del rival al que quieres disparar. Si no eliges, se usa el primero vivo y cambia solo cuando ese rival cae.
- **Marcar al rival (obligatorio en partida):** en la barra inferior, junto a los rivales, hay un botón **MARCAR \<nombre\>** que marca al rival seleccionado:
  1. Selecciona primero al rival en su chip (el chip del rival marcado muestra **✓**).
  2. Pulsa **MARCAR \<nombre\>** (o **REMARCAR** si ya tenía marca). Se abre el panel *MARCAR JUGADOR*.
  3. Apunta la cámara a ese rival, con buena luz y el torso visible, y espera a que el panel diga *Persona detectada*. Pulsa **CAPTURAR MARCA**. El panel se cierra solo y el chip pasa a **REMARCAR ✓**.
  4. A partir de ahí, el juego guarda en ese dispositivo una huella visual de su ropa (color del torso y, si se ven, los muslos) y solo cuenta el impacto cuando la persona frente a la cámara se parece a esa marca.
  - **Solo daña al objetivo seleccionado y marcado.** Si delante hay una persona sin marcar (o un objeto), el disparo gasta bala pero **no** resta vida ni suma impacto; el aviso dirá `SIN MARCA` (falta marcar al objetivo), `PERSONA NO MARCADA` o `ES \<otro jugador\> · NO ES TU OBJETIVO` si esa persona coincide con otro rival que sí marcaste.
  - El overlay de la cámara ayuda a distinguirlo: zonas de colores + **OBJETIVO MARCADO: \<nombre\>** (verde) cuando coincide; torso con línea discontinua y etiqueta amarilla `SIN MARCAR`, naranja `ES \<otro\> · NO ES TU OBJETIVO` o roja `PERSONA NO MARCADA` cuando no.
  - **Cada dispositivo marca a sus rivales:** la marca se guarda solo en tu navegador (`localStorage`, clave `lasertag_player_marks_v1`), asociada a la sala y al jugador. Si cambias de sala, de ropa o de iluminación, vuelve a pulsar **REMARCAR**. Para borrarla, abre el panel y pulsa **BORRAR**.
  - Si dos rivales visten colores muy parecidos, la cámara puede confundirlos: procurad ropas de colores distintos o marcad solo cuando el rival esté bien encuadrado.
  - La **práctica** no necesita marcas: el blanco siempre es válido mientras la pose sea humana.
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

- **Táctil:** botones en pantalla (arma, RECARGAR, DISPARAR, SALIR, TABLA, objetivos, MARCAR).
- **Teclado:** `Espacio` disparar, `R` recargar, `1` pistola, `2` escopeta, `3` sniper, `Esc` cerrar el panel de marcar (o la tabla).

---

## 4. Práctica (1 jugador)

Elige **Práctica** en *Conexión*. Aparece un blanco con 100 HP; al eliminarlo se regenera. Es el modo ideal para probar la cámara, la iluminación y la detección de pose.

---

## 5. Solución de problemas

| Problema | Solución |
|---|---|
| “La cámara requiere HTTPS o localhost” | En el móvil usa la URL `https://IP:8443` del servidor; en el PC `http://localhost:8080`. |
| Permiso de cámara denegado | Actívalo en los ajustes del navegador para esa página y recarga. |
| La cámara está ocupada | Cierra otras apps o pestañas que la estén usando. |
| No detecta el cuerpo | Buena luz, cuerpo completo o medio cuerpo visible, cámara estable a 2–3 m. Sin una pose humana validada (3 lecturas seguidas) el disparo no cuenta. |
| Disparo `SIN MARCA` y el rival no pierde vida | Falta marcar al rival seleccionado: pulsa **MARCAR \<nombre\>**, apunta al rival y pulsa **CAPTURAR MARCA**. |
| `PERSONA NO MARCADA` o `ES \<otro\> · NO ES TU OBJETIVO` | La persona en cámara no coincide con la marca del rival seleccionado (o es otro jugador marcado). Apunta al rival correcto, selecciónalo en su chip o vuelve a marcarlo con **REMARCAR**. |
| `NO HAY UNA PERSONA VÁLIDA EN CÁMARA` / botón CAPTURAR desactivado | La pose no se confirma como persona: acércate, muestra el torso (y brazos) con buena luz, evita tapar la cara y espera a *Persona detectada*. |
| La marca no coincide (camisa/iluminación distintas) | Pulsa **REMARCAR** sobre el rival seleccionado y captura de nuevo. Si dos rivales visten casi igual, la cámara puede confundirlos. |
| “La sala está llena (máximo 6 jugadores)” | Usa otro código de sala; el límite es 6 por sala. |
| “No se encontró el servidor local” | Ejecuta `iniciar-servidor.bat` y abre la página desde la URL que muestra (no abras `index.html` con doble clic). |
| El móvil no carga la URL `https://IP:8443` | Misma Wi-Fi que el PC, firewall de Windows permitiendo Node.js en red privada, y acepta el aviso del certificado. |
| “No se pudo cargar el motor de IA de pose” | En LAN usa el servidor incluido (sirve `vendor/mediapipe/`). En online, sube también la carpeta `vendor/` o permite el CDN. |
| “Falta configurar Supabase” | Ocurre solo si se borraron las credenciales. Deja `config.js` como está o pega URL y clave anon en *Configurar modo online*. |
| No conecta en modo online | Comprueba internet y que el proyecto Supabase no esté pausado. Si acabas de subir la página a GitHub Pages, sube el `index.html` nuevo. Para jugar sin internet usa **Red local / LAN**. |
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
- **IA:** MediaPipe Pose se carga primero desde `vendor/mediapipe/` y, si falta, desde CDN fijado (`@mediapipe/pose@0.5.1675469404`). `supabase-js` solo se descarga al entrar en modo online. Opciones de detección: `minDetectionConfidence: 0.6`, `minTrackingConfidence: 0.55`.
- **Filtro anti-objetos (pose humana):** antes de aceptar una detección se comprueban 33 landmarks, visibilidad de cara/hombros, ancho y horizontalidad de hombros, posición de la cabeza respecto a los hombros, proporciones de cadera/torso cuando son visibles y, en medio cuerpo (sin cadera), al menos una articulación de brazo coherente. Además se exigen **3 resultados válidos consecutivos** (`confirmFrames`) para confirmar persona; si no, no hay zonas de impacto, ni captura de marca, ni daño.
- **Identidad por marca visual:** al capturar una marca se muestrea el fotograma (lienzo interno de 192 px de ancho) dentro del torso (rejilla 12×14) y de los muslos si las rodillas son visibles, y se guarda un histograma de 16 bins (12 de tono con suavizado circular + 4 acromáticos). Al apuntar se compara con el histograma actual (intersección: 72 % torso + 28 % piernas si ambos tienen piernas; si no, solo torso) con umbral `0.58`; si no llega al objetivo, se prueba con los demás rivales vivos marcados para distinguir "otro jugador" de "persona no marcada". Las marcas son locales al dispositivo (`lasertag_player_marks_v1`), con caducidad de 45 días y máximo 80 entradas, y no se envían por la red.
- **Flujo de disparo:** `fire()` gasta la bala y solo envía `HIT_REQ` (o aplica daño en práctica) si el estado de puntería es `target` (persona confirmada + marca coincidente con el rival seleccionado). En cualquier otro estado (`unmarked`, `other`, `intruder`, `no_frame`, `no_target`, `no_pose`) no hay impacto, no sube el contador de hits y se muestra el motivo. La práctica no exige marca.
- **Depuración:** `?debug=1` expone `window.__LT__` (`snapshot()`, `injectAim('CABEZA'|'TORSO'|'EXTREMIDAD')`, `injectPerson(...)`, `feedPose(landmarks)`, `clearAim()`, `aimContext()`, `openMarkMode()`, `closeMarkMode()`, `captureMark()`, `clearMark()`, `fire()`, `reload()`, `selectWeapon()`, `resetPractice()` y `_debug` con `validateHumanPose`, `captureAppearance`, `compareAppearance`, `setMark`, `removeMark`). `injectAim()` simula una pose válida y omite la verificación de marca (solo en debug); `injectPerson()` usa una pose realista que sí pasa por el filtro y la verificación de identidad. `snapshot()` incluye `aim`, `humanEval`, `freshHuman`, `markMode`, `selectedMarked`, `marksCount`, `markChipCount`, etc. `&nopose=1` sustituye la IA por un stub para pruebas sin cámara.
- **Opciones del servidor:** `node server.mjs --http-only`, `--http-port 8080`, `--https-port 8443`.
- **Privacidad:** el vídeo de la cámara no sale del dispositivo; solo viajan mensajes pequeños de estado del juego.
