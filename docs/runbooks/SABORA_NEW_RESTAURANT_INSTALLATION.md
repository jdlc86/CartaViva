# Guía de instalación de un nuevo restaurante Sabora

**Mapa de instalación reutilizable, complementario al contrato normativo V2.** Un restaurante por instalación, con recursos e identidades exclusivos. No es un segundo instalador ni una vía alternativa de release. Aplicar las puertas y autorizaciones de [V2](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md) y el [runbook único](SABORA_S58_RELEASE_V2_RUNBOOK.md). Las actas de la instalación actual son ejemplos históricos, nunca credenciales, recibos o autorizaciones reutilizables.

| Etapa | Preparación y salida verificable | Referencia |
|---|---|---|
| 1. Identidad de instalación | Cuenta propietaria, repositorio, proyecto Supabase, dominios y recursos VPS propios. Inventariar y adaptar referencias fijas del código/workflows a la nueva instalación, revisar y ejecutar CI exacta. No copiar secretos de otro restaurante. | V2 §§1–3 y 6 |
| 2. Gobierno GitHub | main protegido y CI obligatoria; Environment sabora-live solo rama main; Issue abierto del propietario. No habilitar readiness por anticipado. | V2 §2 |
| 3. Credenciales SSH | Abrir Codespace sobre main, comprobar gh, resolver 403 con autenticación web de propietario, pin host obtenido por canal independiente, ejecutar script versionado, guardar dos secretos y registrar automáticamente pública/huellas en Issue. Comprobar las dos actas. | [Procedimiento completo, incluido diagnóstico 403/404](SABORA_RELEASE_SSH_PREPARATION.md) |
| 4. Infraestructura exclusiva | Preparar y comprobar rutas, cuentas, herramientas, artefactos CI, TLS, redes y reglas exclusivas, reservas sin colisión. Instalar solo componentes faltantes tras inventario y cotejo de hashes. No modificar recursos ajenos. | V2 §§3–4 y runbook único, etapa 4 |
| 5. Supabase y ROOT | Proyecto dedicado, identidad TLS, catálogo inicial y migraciones aprobadas, inventario runtime, custodia efectiva §11, provisión y ROOT con recibos genuinos. No copiar el vínculo histórico de otro proyecto; §12 es una decisión particular de continuidad de esta instalación. No repetir migraciones ya aplicadas. | V2 §§4, 8–12 y runbook único |
| 6. Publicación y observabilidad | DNS/TLS de ambos dominios, egress específico, receptor durable existente de Sabora configurado en la cuenta del nuevo restaurante y ACK real, mounts y manifiesto final. | V2 §4 y runbook único |
| 7. Primer arranque | Aprobar el SHA exacto, instalación y aislamiento completos, autorizar el deploy gobernado. Verificar readiness, ambas PWA, receptor y aceptación del propietario. Excepción de datos ficticios/copia diferida solo si se aprueba explícitamente para esa instalación; no darla por heredada. | V2 §§2, 4, 7 y 10 |
| 8. Operación | Política de copias/restauración y mantenimiento conforme al contrato, revocación de credenciales temporales tras comprobar el canal permanente, release posterior autorizado. | V2 y runbook único |

## Estado de madurez de esta guía

El recorrido SSH de generación y custodia GitHub ha sido ejecutado con éxito en Sabora S64, incluyendo recuperación del 403 de Codespaces. El controlador y otros materiales de host de la instalación actual tienen actas separadas; no se ha completado aún la instalación integral ni la aceptación de primer despliegue. Esta guía se ampliará a partir de evidencias de hitos reales y revisiones normativas, sin afirmar que los pasos pendientes sean ya un instalador automático probado. El script SSH permite cambiar propietario/repositorio/Issue/host/pin por parámetros; la aplicación y sus workflows todavía contienen referencias específicas que deben adaptarse y verificarse antes de reutilizarlos. No introducir nuevos workflows o servicios para duplicar los existentes.


## Etapa 6 — publicación manual del receptor durable de alertas Cloudflare

**Procedimiento para un operario, no una nueva arquitectura ni autorización automática.** El operario puede ser el propietario o un técnico autorizado, en su PC (Windows/Linux), con Git, Node compatible y Wrangler. No requiere Gateway Browsers, otro VPS, GitHub Actions adicional, otro Worker ni una cuenta temporal. El receptor de alertas de release no es el backend de la aplicación ni un servicio de correo. La publicación Cloudflare es una actuación separada del deploy de Sabora al VPS. Fuente: contrato V2 §4, runbook único y código del SHA operativo. En esta instalación el SHA es `ac45fef46e076d8627e73407425fd3d225c53bf1`; en otro restaurante se sustituye por su propio SHA certificado y se revisa su scope. Procedimiento documentado el 02-12-2026; aún no ensayado materialmente en Cloudflare para Sabora.

### A. Identidad, alcance y preparación (sin publicar)

1. El propietario autoriza específicamente la cuenta Cloudflare y la publicación de **un solo** Worker exclusivo del restaurante. En el panel [Workers & Pages](https://dash.cloudflare.com/) verificar cuenta, plan/límites, subdominio workers.dev ya habilitado y que el nombre elegido no pertenece a otro recurso. Para Sabora se propone el nombre versionado `sabora-alert-receiver`; para otro restaurante elegir uno exclusivo. Si ya existe, conciliar versión, propietario, bindings y migración antes de cualquier actualización. No sustituir un Worker preexistente por inferencia, no tocar Fleetia, zonas, DNS, rutas, certificados ni configuración general de otros servicios. Si falta activar workers.dev a nivel de cuenta, identificar la acción y obtener permiso específico; no usar dominios de otros proyectos.
2. Obtener el checkout de solo trabajo del SHA certificado, limpio y separado del desarrollo. Por ejemplo, desde el repositorio de ese restaurante (terminal Git Bash/Linux; adaptar las variables a PowerShell si corresponde):
   ```bash
   git fetch origin main
   git worktree add --detach /RUTA/PRIVADA/sabora-worker SHA40_APROBADO
   cd /RUTA/PRIVADA/sabora-worker
   git rev-parse HEAD
   git status --porcelain
   git show HEAD:deploy/sabora-alert-receiver/wrangler.toml
   ```
   Sustituir marcadores antes de ejecutar; verificar SHA completo y estado limpio. Conservar los dos archivos `deploy/sabora-alert-receiver/worker.mjs` y `wrangler.toml` del mismo SHA; no generar un Worker de ejemplo. Cotejar sus hashes SHA256 contra Git y registrar la versión de Wrangler efectivamente usada. Usar una versión compatible revisada, instalada en una carpeta temporal del operador, no añadir dependencias al monorepo. Los comandos siguientes usan `npx --yes wrangler@VERSION_VERIFICADA` como marcador; sustituir VERSION_VERIFICADA por la versión exacta elegida tras consultar la documentación y comprobar la procedencia del paquete. No ejecutar el marcador literal.
3. En la terminal local del operario:
   ```bash
   npx --yes wrangler@VERSION_VERIFICADA --version
   npx --yes wrangler@VERSION_VERIFICADA whoami
   # Solo si no está autenticado en la cuenta correcta:
   npx --yes wrangler@VERSION_VERIFICADA login
   npx --yes wrangler@VERSION_VERIFICADA whoami
   ```
   Completar OAuth en el navegador **local** con la cuenta del propietario y permisos necesarios de Workers; nunca enviar token, contraseña, código de dispositivo o cookies a ChatGPT, GitHub o registros. Si usa un token previamente autorizado, conservarlo exclusivamente en su gestor local, sin imprimirlo ni pegarlo en comandos. Comprobar la cuenta exacta, no asumir que la sesión anterior corresponde a Sabora.
4. Determinar `RECEIVER_HOST` mediante el nombre exclusivo y el subdominio workers.dev **real** de esa cuenta, sin esquema, puerto o ruta. Determinar `SABORA_SOURCE_IPV4` mediante observación autorizada del origen público efectivo de salida de Sabora (no la IP del PC, del ejecutor Gateway ni un valor supuesto). Cotejar con el VPS y su ruta de salida aprobada. El receptor solo admite ese IPv4 mediante el encabezado de origen suministrado por Cloudflare; no falsificarlo. Si el origen efectivo es incierto, STOP.
5. Crear una carpeta privada de preparación con copias exactas de worker.mjs y wrangler.toml. En la copia TOML añadir solo `account_id = "ID_REAL_DE_LA_CUENTA"` en el nivel raíz (antes de los bloques de bindings) y, si otro restaurante lo necesita, el nombre exclusivo aprobado. Mantener `main`, fecha de compatibilidad, workers_dev, preview_urls=false, binding `SABORA_RECEIPTS`, clase `SaboraReceipts` y migración `v1` con `new_sqlite_classes`. No editar el código certificado ni cambiar el mecanismo de migraciones por novedades del proveedor. Revisar el diff y los valores del ámbito antes de publicar. No copiar una cuenta ni hostname de otro restaurante. Las dos variables son identificadores de configuración, no secretos; no publicar credenciales.
6. Desde esa carpeta privada ejecutar el dry-run con el nombre/host/IP efectivos:
   ```bash
   npx --yes wrangler@VERSION_VERIFICADA deploy --config wrangler.toml --dry-run --var "RECEIVER_HOST:HOST_REAL" --var "SABORA_SOURCE_IPV4:IPV4_REAL"
   ```
   Cotejar cuenta, nombre y binding; un dry-run PASS no demuestra que exista un Worker alojado ni que responda. Si falla por versión, permisos o migración, investigar sin crear un recurso alternativo ni modificar el SHA operativo.

### B. Publicar una vez en la cuenta autorizada

Solo con la autorización de A.1 y sin colisión o estado incierto:
```bash
npx --yes wrangler@VERSION_VERIFICADA deploy --config wrangler.toml --var "RECEIVER_HOST:HOST_REAL" --var "SABORA_SOURCE_IPV4:IPV4_REAL"
```
No usar --temporary, --yes para aceptar avisos destructivos del deploy, rutas de zonas, custom domains, ni borrar/recrear namespaces. El --yes de npx únicamente admite la instalación del paquete revisado. Si el comando solicita crear otro recurso, ampliar permisos o sobrescribir un Worker, detener y conciliar. La primera publicación debe crear su Durable Object SQLite mediante la migración existente. Registrar el ID de versión/despliegue, hora UTC y URL real; comprobar en Workers & Pages > Worker > Settings/Bindings y Deployments que la cuenta, variables, binding SQLite, versión activa y endpoint coinciden. No registrar tokens. Si la publicación pierde confirmación, comprobar estado vivo antes de reintentar: no redeploy a ciegas.

### C. Comprobación material del receptor (separada del release)

URL esperada: `https://HOST_REAL/release-postcheck`. No hay una ruta GET de salud. La prueba positiva se hace **desde el origen Sabora autorizado**, con TLS público verificado y reloj UTC correcto; puede utilizarse el operador del VPS mediante el canal autorizado para una prueba acotada, sin arrancar contenedores ni alterar redes. Un ACK desde el VPS acredita el receptor y la salida de ese origen, **no** el egress final del contenedor de Sabora. Si el operario no tiene ese acceso, coordinarlo con quien sí lo tenga; no trasladar credenciales entre agentes.

Construir el cuerpo de prueba con el orden exacto `at,correlation,project,releaseSha,schema`, sin espacios añadidos ni salto de línea, `at` ISO UTC con milisegundos reciente (30 s), `correlation` aleatorio de 32 bytes en hex, `project=sabora`, SHA de 40 hex certificado, `schema=sabora-release-postcheck/v1`. POST HTTPS con Content-Type application/json, sin redirecciones ni compresión del cuerpo. El Worker no recibe información de clientes ni contraseñas. El siguiente ejemplo Node 22 es una sonda de aceptación manual, no un nuevo servicio ni script de release; ejecutar únicamente desde el origen admitido, sustituyendo marcadores y dentro del alcance autorizado:

```javascript
// Guardar temporalmente como probe.mjs, fuera del repositorio.
import { createHash, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
const [host, sha] = process.argv.slice(2);
assert.match(host, /^[a-z0-9][a-z0-9.-]+\.workers\.dev$/);
assert.match(sha, /^[a-f0-9]{40}$/);
const url = 'https://' + host + '/release-postcheck';
const event = {
  at: new Date().toISOString(),
  correlation: randomBytes(32).toString('hex'),
  project: 'sabora',
  releaseSha: sha,
  schema: 'sabora-release-postcheck/v1'
};
const body = JSON.stringify(event);
const post = () => fetch(url, {
  method: 'POST', redirect: 'error',
  headers: { 'content-type': 'application/json' },
  body, signal: AbortSignal.timeout(7000)
});
const res = await post();
assert.equal(res.status, 200);
const ack = await res.json();
assert.deepEqual(Object.keys(ack).sort(),
  ['schema','project','releaseSha','correlation','receivedSha256','receivedAt'].sort());
assert.equal(ack.schema, 'sabora-alert-reception/v2');
assert.equal(ack.project, event.project);
assert.equal(ack.releaseSha, sha);
assert.equal(ack.correlation, event.correlation);
assert.equal(ack.receivedSha256, createHash('sha256').update(body).digest('hex'));
assert.ok(Math.abs(Date.now() - Date.parse(ack.receivedAt)) <= 30000);
const duplicate = await post();
assert.equal(duplicate.status, 409);
console.log(JSON.stringify({ receiver: url, positive: 200, replay: 409, ack }));
```

Ejecutar `node probe.mjs HOST_REAL SHA40_APROBADO` y conservar solo evidencia saneada. La prueba duplicada debe ocurrir dentro de 30 s; si se supera esa ventana, no declarar 409 acreditado. Completar negativas de forma acotada: desde origen distinto y autorizado para la prueba enviar POST válido y esperar 403; desde origen admitido, JSON inválido o evento caducado 400; GET sobre la ruta 404. No manipular cabeceras de origen para simular una prueba real. Mantener límites del código (12/min, 256 almacenados); no ejecutar una carga ni eliminar receipts. Conservar ACK y replay, que acreditan recepción correlacionada y deduplicación del servicio alojado; no afirman persistencia ante reinicio no ensayado.

### D. Entrega al instalador V2 y cierre

Registrar en Issue operativo: SHA del código y hashes, versión de Wrangler, cuenta/Worker verificados sin secretos, versión activa y hostname, binding/migración, origen efectivo, matriz PASS/FAIL/NOT RUN de pruebas, ACK y su correlación/hash y limitaciones. El instalador utiliza la URL exacta como `config.alert.url`, y deriva la política de salida exclusivamente de destinos/puertos/IP verificados según V2. No ampliar allowlist indiscriminadamente, ni publicar controller.json/installation.json con valores provisionales. La comprobación final durante el release usa `checkReleaseReadiness` y `verifyAlertReceptionV2` desde el contenedor egress; sigue pendiente hasta ese recorrido. No habilitar readiness por la publicación del Worker. Si la sesión OAuth temporal ya no se necesita, retirarla conforme al alcance autorizado; no revocar credenciales compartidas o borrar recursos de terceros.

**Referencias oficiales consultadas 02-12-2026:** [Wrangler: login/whoami](https://developers.cloudflare.com/workers/wrangler/commands/general/), [deploy/dry-run/var](https://developers.cloudflare.com/workers/wrangler/commands/workers/), [configuración y account_id](https://developers.cloudflare.com/workers/wrangler/configuration/), [Durable Objects](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/). El código y las decisiones Sabora son la fuente de verdad de su contrato; las referencias del proveedor solo documentan la operación de sus herramientas.


## Etapa 4 — configuración no secreta del entorno Compose (validación S64)

Preparar el fichero privado `/etc/sabora/release/runtime.env` únicamente tras cotejar el SHA exacto certificado, su paquete de CI y la asignación del restaurante. No copiar los dominios, IP ni código de otro restaurante. Las referencias de despliegue actuales de Sabora siguen fijadas en código y requieren adaptación revisada antes de reutilizar esta guía en otra instalación.

| Variable | Fuente del valor |
|---|---|
| SABORA_OPERATIONAL_MANIFEST_FILE | /etc/sabora/runtime/activation.json |
| SABORA_OPERATIONAL_SECRETS_DIR | /etc/sabora/runtime/secrets |
| SABORA_EGRESS_POLICY_FILE | /etc/sabora/runtime/egress-policy.json |
| SABORA_EGRESS_ALLOWLIST_NETWORK | Red filtrada exclusiva de salida; sabora_egress_filtered en esta instalación |
| SABORA_RESTAURANT_CODE | Código público aprobado y efectivamente usado en el paquete web de CI; no usar el valor de laboratorio |
| SABORA_INGRESS_BIND_IP | IPv4 específica de publicación, no wildcard |
| SABORA_CLIENT_HOST | Host PWA cliente aprobado |
| SABORA_MANAGEMENT_HOST | Host PWA gestión aprobado y distinto |
| SABORA_WEB_TLS_DIRECTORY | /srv/sabora/tls |
| SABORA_INGRESS_FILTERED_NETWORK | Red filtrada exclusiva de entrada; sabora_ingress_filtered en esta instalación |

El fichero contiene solamente estas variables no secretas. Conservar configuración anterior si existe y conciliar en vez de sobreescribirla. Preparar en staging root-owned con umask 077; contrastar hashes de los dos Compose del SHA certificado, Compose privado y nombres/labels/redes Sabora. Renderizar con entorno limpio, nombre de proyecto sabora, las dos fuentes y el overlay del controlador; validar el JSON con `validateClosedCompose` del mismo artefacto. Para una prueba offline de configuración pueden utilizarse IDs sintéticos únicamente en el overlay temporal, nunca en un manifiesto de instalación/release, carga de imagen o despliegue. Publicar solo runtime.env tras PASS, mediante creación exclusiva durable root:root 0600, sin enlaces restantes ni ACL adicionales. Verificar digest y limpieza de staging. No ejecutar compose up, crear mounts ficticios, modificar redes ni habilitar readiness. El hash del fichero real se incorpora a controller.json cuando todas sus demás evidencias estén acreditadas.

**Evidencia Sabora 02-12-2026:** [acta S64](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7342272782). El paquete CI aprobado usa SABORA_00; Compose 5.5.1 y el validador real dieron PASS al render offline. Se publicó exclusivamente runtime.env. Los padres y ACL de runtime/TLS coinciden con el contrato. Esto no valida inventario de secretos, manifiesto final ni egress material. No repetir esta preparación salvo deriva o cambio autorizado.

Para la etapa 6, una observación HTTPS IPv4 directa desde el VPS autorizado a `https://www.cloudflare.com/cdn-cgi/trace` permite comprobar el origen público que observa el proveedor (usar solo la línea ip, sin proxy ni redirecciones). En S64 se observó 146.59.145.64. Esta evidencia acredita el origen del host, no el del futuro contenedor egress; comprobar el ACK desde el origen autorizado y el postcheck real por separado.


### Resultado material de la etapa 6 — S64 (02-12-2026)

[Acta final del receptor](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7342563232): GO material. Wrangler 4.170.0 / Node 22.23.1, dry-run PASS; el OAuth local agotó su plazo pese a la autorización del propietario en navegador. Según el acta, el operador completó la publicación mediante la API autenticada de Cloudflare, independiente del conector de ChatGPT. El procedimiento normal de instalación sigue siendo Wrangler; no se añade otro requisito ni se convierte ese incidente en un mecanismo de despliegue obligatorio. El acta no identifica el método concreto de custodia de la credencial utilizada por el operador: no afirmar que se creó o revocó un token específico sin evidencia. No guardar credenciales en documentación.

Worker activo al 100 %, clase SQLite SaboraReceipts, migración v1 y binding SABORA_RECEIPTS. URL material de esta instalación: https://sabora-alert-receiver.julopezcardona.workers.dev/release-postcheck . No reutilizar el hostname, cuenta ni origen IP de Sabora en otro restaurante. Las sondas alojadas de ACK 200, replay 409, origen ajeno 403, evento inválido/caducado 400 y GET 404 constan en el acta. El job Gateway job_01M8VWXHMH00D5GKPBE9QJTYN4 fue recuperado por ChatGPT con estado succeeded y salida original que acredita 200/409/400/400 y el ACK exacto; las negativas 403/404 y la configuración del proveedor se sustentan en el informe del operador, no en esa ejecución Gateway. No repetir publicación ni sondas nominales si no cambia versión/configuración. Persistencia ante reinicio, egress real del contenedor y postcheck integral siguen NOT RUN. La puerta de recepción previa está satisfecha; el primer despliegue sigue NO-GO hasta acreditar las demás condiciones V2. No habilitar readiness por este resultado aislado.

### Cotejo de destinos y preadmisión V2 ensayados en S65

1. Partir del inventario autorizado del restaurante y del perfil de activación. Extraer del renderizador certificado el endpoint PostgreSQL de sesión, el emisor Auth y los hosts de las funciones habilitadas. Añadir la URL exacta del receptor al firewall de salida para el postcheck desde `sabora-egress`. Conservar la conexión PostgreSQL directa `verify-full` del proceso DBA como circuito separado.
2. Desde el host autorizado, obtener las IPv4 de los destinos nominados y verificar TLS con SNI sin autenticación de aplicación, envío de correo ni notificaciones. Para PostgreSQL, usar la negociación TLS de PostgreSQL, el nombre exacto de pooler y la CA aprobada del fichero referenciado por el manifiesto. En S65 la CA pública del sistema no reconoció la cadena del pooler y la CA ya instalada sí verificó las tres IPv4. Para Auth, correo y Push se verificó TLS público. El ACK alojado del receptor se reutilizó y solo se obtuvo DNS en este paso.
3. Contrastar las dos entradas DNS proxy exactas con la dirección autorizada, el modo SSL aplicable y TLS público para ambas PWA en el puerto del contrato. Conservar evidencia de certificados, reglas y reservas propias. El handshake con Cloudflare comprueba el tramo público; el primer postcheck V2 acredita el origen y los bytes servidos.
4. Leer por nombre las tres redes propias, los endpoints, las dos tablas nft nominadas y los indicadores de posible colisión de las rutas y el puerto. Preparar con `renderSaboraEgressGuard` las entradas TCP exactas de los destinos observados en el bridge propio, con denegación por defecto. El render y los rechazos de wildcard y duplicado pasaron en S65. La copia de direcciones observadas caduca con la resolución o el entorno. Validar sintaxis sin aplicar, revalidar DNS y reserva activa/inactiva, y aplicar únicamente después de la autorización específica. Registrar hash canónico y comprobación material posterior.
5. Si el perfil efectivo de acceso, redacción y retención de logs no satisface la guarda de custodia, detener la provisión. Solicitar a Supabase el perfil soportado para el proyecto, conservando auditoría. Una lectura de `pg_settings` por conector permite detectar incompatibilidades, pero la acreditación exige sesión directa y sonda sintética autorizadas. Conservar los recibos y el SHA ya certificado.

El ensayo S65 acredita las observaciones y el render. Aplicación de reglas, reserva, admisión V2, egress del contenedor y despliegue tienen evidencia y autorización propias. [Matriz de resultados](../reviews/SABORA_S65_INTEGRAL_FIRST_RELEASE_RESULTS_2026-12-02.md).
