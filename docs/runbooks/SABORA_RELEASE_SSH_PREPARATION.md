# Preparación reutilizable de identidad SSH de release — V2

Este es un recurso de preparación del propietario, no un instalador del VPS, no un workflow de release y no una autorización de deploy. Sustituye la copia manual de la clave pública por el patrón S48 de registro en GitHub. El [contrato normativo V2](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md) conserva prioridad.

## Una vez por instalación (un restaurante)

1. Preparar el repositorio de ese restaurante y su cuenta de propietario, rama main protegida, Environment sabora-live limitado exclusivamente a la rama main y un Issue abierto de instalación. El VPS, proyecto Supabase, dominios y credenciales deben pertenecer a esa instalación. No reutilizar claves privadas, secretos, recibos ni identidades de otro restaurante.
2. Obtener por canal independiente autenticado (por ejemplo consola del proveedor) la clave pública Ed25519 del servidor y su fingerprint SHA256. No confiar solo en ssh-keyscan ni en un pin de otro VPS. La línea known_hosts tiene exactamente el host del workflow, ssh-ed25519 y la clave pública. Si cambia el host, contrastar también el contrato de release.
3. Desde Codespaces o una terminal Linux de confianza, autenticar gh como propietario, con permisos para consultar configuración de rama/Environment y administrar sus secretos. **Antes de generar ninguna clave**, realizar la comprobación completa de acceso descrita abajo.
4. Ejecutar el script versionado:

```bash
bash scripts/ops/sabora-prepare-release-ssh.sh OWNER/REPO ISSUE HOST 'HOST ssh-ed25519 CLAVE_PUBLICA_HOST' 'SHA256:HUELLA_HOST'
```

El script comprueba propietario, repo, main protegido, Issue, Environment limitado a main y pin exacto. Si encuentra cualquiera de los dos secretos de release existentes, se detiene: no rota, sobrescribe ni borra automáticamente. Genera una nueva Ed25519 con archivos temporales privados fuera del checkout, registra únicamente la pública y huellas en el Issue como pendiente, guarda SABORA_SSH_KNOWN_HOSTS_B64 y SABORA_SSH_KEY_B64 por stdin en el Environment, comprueba los nombres y publica confirmación. Retira los temporales al salir. No cambia configuración de GitHub, no inicia SSH, no concede privilegios ni activa readiness.

5. El operador de instalación verifica autor del Issue, coincidencia de huellas, confirmación y procedencia, y solo entonces configura la pública en la identidad exclusiva sabora-release con restrict y command fijo, según V2. Verificar pin, acceso y negativas sin tocar SSH compartido. Un receipt pendiente o parcial exige conciliación, no reintento automático. Si se produjo un alta parcial, revisar el estado real de ambos secretos y la clave pública registrada; cualquier retirada o rotación es decisión separada del propietario. No pedir la privada al operador.

## Codespaces: autenticación y ejecución comprobadas en S64 (02-12-2026)

- En el repositorio del nuevo restaurante, seleccionar main y abrir Code → Codespaces → Create codespace on main. Abrir Terminal → New Terminal. No es necesario instalar herramientas en el PC del propietario.
- Confirmar en Settings → Environments que existe exactamente sabora-live, sin punto final ni variantes. En Deployment branches and tags seleccionar ramas/tags específicos y admitir solamente la rama main (no un tag con ese nombre). Conservar la protección de main. No activar SABORA_RELEASE_AGENT_READY durante esta preparación.
- Comprobar la identidad y los permisos **antes del script**:

```bash
gh api user --jq .login
gh secret list --env sabora-live --repo OWNER/REPO
```

Si aparece `Resource not accessible by integration (HTTP 403)`, Codespaces está usando una credencial de integración que no puede administrar los secretos. No aumentar los permisos de un runner ni crear un token manual innecesario. En la terminal actual:

```bash
unset GH_TOKEN GITHUB_TOKEN
gh auth login --hostname github.com --web
gh api user --jq .login
gh secret list --env sabora-live --repo OWNER/REPO
```

Completar la autenticación web con la cuenta propietaria correcta, siguiendo el código de dispositivo de gh si se solicita; no comunicar el código ni el token a terceros. Si la lista sigue fallando o la identidad no coincide, STOP. Un 404 requiere verificar primero el nombre exacto de repo y Environment, y sus permisos. La lista muestra nombres, no valores. Si ya existe cualquiera de los dos secretos de release, conciliar el estado antes de continuar; no sobrescribirlos.

- Una vez comprobado el acceso, ejecutar el script del paso 4 desde la versión aprobada de la guía. Si todavía está en una rama de preparación no integrada, obtener exclusivamente su commit aprobado con git fetch y git show a un archivo temporal y retirarlo al salir; no cambiar main ni usar automáticamente el último HEAD mutable. Tras su integración ordinaria se usa el archivo versionado del checkout aprobado.
- Si el script indica CONFIGURACION COMPLETADA, comprobar en el Issue las dos publicaciones del propietario: clave pública y huellas (pendiente), luego SABORA_SSH_PREP_COMPLETED para exactamente la misma huella y pin. No copiar la clave al chat. El operador vuelve a calcular la huella de la pública y comprueba la coincidencia del pin con el host admitido antes de instalar. No confundir la escritura de secretos con una prueba de conexión SSH.
- Si el fallo ocurre antes de generar la clave y antes de escribir secretos, corregir la causa y ejecutar el mismo script. Si ocurre después del registro pendiente o de una escritura de secretos, STOP y conciliación; no volver a generar claves por defecto. Los temporales del script se limpian al finalizar. Cerrar el Codespace cuando ya no se necesite y revocar/salir de la sesión de gh del Codespace si corresponde; no retirar los secretos de release.

**Evidencia real:** en S64 se observó HTTP 403 al listar los secretos; el script se detuvo antes de generar material. Tras autenticación web de propietario, la ejecución real publicó el [registro de clave pública](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7340552958) y la [confirmación de ambos secretos](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7340554176), ambos de jdlc86, mismo cliente/pin. Esta evidencia acredita el recorrido GitHub, no aún la conexión ni el deploy.

## Alcance de reutilización

Este procedimiento admite otro owner/repo/host/pin sin editar el script. No convierte aún el producto completo en una plantilla de despliegue universal: los scopes de repo, propietario, IP, dominios, proveedor y proyecto Supabase que hoy están fijados en los contratos y workflow requieren su propia parametrización, revisión y pruebas para una nueva instalación. Cada restaurante conserva su entorno y sus secretos nuevos. El primer despliegue de Sabora sigue usando el SHA operativo certificado hasta finalizar sus puertas materiales. No fusionar este recurso para cambiar dicho SHA antes de tiempo.

Para el restaurante actual, conservar las actas de S48 (Issue #84, pin comprobado por el propietario) y S64 (Issue #97). Los secretos de bootstrap anteriores no son los de release y se mantienen hasta una retirada autorizada. El script no sustituye las comprobaciones de aislamiento, SQL, ROOT, alerta, manifiesto final ni aceptación.

## Compatibilidad del servidor: comprobación previa de sudo (S64)

Antes de publicar la clave pública o la regla de sudo, registrar la implementación efectiva mediante `sudo --version`, `visudo --version` y la resolución de ambos ejecutables. Validar la plantilla de la versión certificada con `visudo -cf ARCHIVO_CANDIDATO` en staging privado. No cambiar el proveedor sudo, las alternativas del sistema, el daemon SSH ni la configuración de otros usuarios para resolver incompatibilidades. Si la validación falla, STOP antes de publicar cualquiera de los dos archivos; conciliar estado y limpiar temporales.

Caso real del 02-12-2026: VPS con sudo-rs 0.2.13-0ubuntu1.2 y visudo-rs 0.2.13 activos; sudo clásico también instalado, no activo en la ruta usada por el lanzador. La plantilla certificada contiene `!requiretty`, opción que visudo-rs no reconoce. Job `job_01M8V0MPQ100MX5S69AY2GEA4H` falló en el análisis sintáctico, antes de publicar clave o regla. Conciliación `job_01M8V0NEF500RWR55VTACREV8X` SUCCESS: cuenta bloqueada, sin clave ni sudoers, sin manifiesto y temporales eliminados. Un candidato sin esa opción pasó exclusivamente el parser (`job_01M8V0NYY5006QR2E46X2M49H2`); **no está aprobado ni instalado**. La compatibilidad material exige conservar comando literal sin argumentos, NOSETENV, entorno acotado y denegación de cualquier otro sudo; validar antes de publicar, probar comportamiento real y registrar decisión. No tratar parser PASS como prueba de autorización o SSH real. No cambiar el SHA operativo para arreglar este fallo sin conciliación de los recibos y decisión de integración.


### Resolución material de la incompatibilidad (S64, 02-12-2026)

La documentación upstream de [sudo-rs](https://github.com/trifectatechfoundation/sudo-rs/blob/main/FAQ.md) confirma que deliberadamente no implementa requiretty; [manual Ubuntu de la versión efectiva](https://manpages.ubuntu.com/manpages/resolute/man5/sudoers-rs.5.html) documenta env_reset y NOSETENV. El transporte SSH aprobado no asigna TTY. Con la autorización del propietario para corregir/investigar, la única adaptación de la plantilla del SHA operativo ha sido retirar exactamente la opción `!requiretty` del fichero de configuración local de Sabora. Mantener `!setenv,env_reset,secure_path=/usr/bin:/bin` y la autorización literal `(root) NOPASSWD: NOSETENV: /etc/sabora/release/bin/root-entry ""`. No editar la copia del artefacto certificado. Para otro host, usar la plantilla original si la implementación efectiva la admite; no adaptar por inferencia ni cambiar la alternativa sudo global. Con sudo-rs equivalente, derivar candidato únicamente si aparece esa incompatibilidad, cotejar el diff y validar con visudo antes de publicar.

**Pruebas reales:** job `job_01M8V0YDDR007CEG57EXE2KJXN` comprobó comando permitido sin TTY y denegación de otros comandos, pero clasificó como fallo que -E alcanzara el lanzador. No contar ese ensayo como PASS global. El ensayo corregido `job_01M8V0ZP22000WPGG3KQ2NDXE2` PASS en namespace de mounts privado: política candidata aislada y sonda inerte en lugar de Node únicamente dentro del namespace, lanzador ELF real, usuario sabora-release. El entorno del intérprete quedó limpio incluso con marcadores sintéticos y -E (sudo-rs advierte que ignora esa opción), petición selectiva de variable no permitida rechazada, otros comandos/argumentos denegados. Binario Node real intacto tras ensayo. No se modificó política compartida ni se ejecutó deploy.

**Publicación:** `job_01M8V110HR00WX8SQSYM0HQ6CC` SUCCESS. Regla exclusiva `/etc/sudoers.d/sabora-release` root:root 0440, SHA256 `04638996198062a24ceadaa708c95be86da8d52fc07948f5e3d75dc66eabcd12`; parser y listado efectivo muestran solo root-entry sin argumentos, NOSETENV/NOPASSWD. Ejecución real sin TTY alcanzó el controlador, que rechazó la instalación incompleta (installation.json ausente). Consultas de autorización para true, sh, docker y argumentos adicionales denegadas. Solo después se publicó la única clave pública del Issue del propietario con restrict,command fijo, en `/etc/sabora/release/ssh-home/.ssh/authorized_keys` root:root 0644, huella cotejada; cuenta password locked, sin grupos suplementarios. Sin cambio del sshd compartido, alternativas sudo, código del artefacto, main ni otros proyectos. El acceso desde runner GitHub con la privada todavía requiere prueba real autorizada: **no confundir política efectiva local con SSH end-to-end ni habilitar readiness**. Para instalaciones nuevas reproducir estos controles de configuración, no reutilizar la clave ni el digest de un artefacto de otro SHA.
