# Sabora V2 — recorrido único de release

**Candidato S59 en el Draft #98.** Ámbito exclusivo de CartaViva, un restaurante y dos PWA. V2 §§1–12.1 conserva su vigencia. §13 recoge la redacción candidata de S59. Gateway se reserva a diagnóstico no crítico. El componente local `sabora-egress` conserva la política de red de Sabora. [Ampliación S59](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7312238952) · [Contrato V2](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md) · [PR #98](https://github.com/jdlc86/CartaViva/pull/98).

## Antes del primer ensayo ficticio

| Etapa | Responsable y precondición | Acción y salida verificable | STOP |
|---|---|---|---|
| 1. Certificar código | Propietario y revisión. Candidato revisado y decisión de integración separada. | Comprobar protección de `main`, CI del SHA exacto y los artefactos del run de push. `web-publication` produce el árbol del controlador y sus lanzadores. El workflow de release localiza el paquete de aplicación por SHA. El job PG17 usa `plan <SHA40>` del ejecutor delta y registra 103+15 e integridad en el log. El operador puede reproducirlo offline si falta ese dato. | SHA, procedencia, checks aplicables, paquete o artefacto ausentes o divergentes. El run de PR acredita ingeniería. Para operación se requiere evidencia certificada de `main`. |
| 2. Delta SQL estructural | Propietario autoriza el SQL del SHA y digests concretos. DBA temporal admitido bajo §8, con aislamiento Sabora y custodia privada. | Conservar el recibo genesis de §9. Verificar identidad y TLS directo `verify-full` con CA y pin independientes, exclusión DDL/roles, CV005, 23 LOGIN y 22 capacidades. El ejecutor delta existente conserva intención privada, ledger por COMMIT y recibo del SHA final. Última observación registrada de RESTAURANTE: 103/103 genesis una vez, tabla delta ausente. | R4 sigue sin admisión legítima acreditada. Un resultado incierto o un prefijo parcial exige conciliación. Actions y las cuentas de SSH de release y bootstrap carecen de autoridad DBA. [Evidencia histórica](https://github.com/jdlc86/CartaViva/pull/96#issuecomment-7309878177). |
| 3. Provisión H1 y ROOT | Operador autorizado por separado. Custodia demostrada según §11 y vínculo privado §12 entre genesis, stage/Auth históricos, inventario, sujeto ROOT y recibo delta final. | Reutilizar el vínculo revisado. Provisión transaccional de nueve LOGIN con SCRAM y seis firmantes HMAC, con acceso, parámetros, logs, errores, redacción, retención y exportación verificados. Emitir la concesión ROOT por el circuito existente y su autorización específica. Conservar recibos y SHA de origen. | R6 NOT RUN. Política efectiva de custodia pendiente. Detener ante intento previo incierto, vínculo divergente, sujeto incorrecto o exposición no descartada. |
| 4. Instalación V2 de una vez | Propietario aprueba alcance de instalación. Instalador acotado a Sabora, con acceso root por el canal de mantenimiento que se acredite. Puede prepararse en paralelo a SQL. | Usar los directorios `controller-artifact` y `controller-launchers` del artefacto `sabora-real-docker-release-driver-lab` de CI certificada. Cotejar procedencia del run, SHA, hashes de los lanzadores y herramientas de la plataforma, permisos, mounts, TLS, reserva de redes y reglas exclusivas. Derivar el inventario desde el `artifact.json` original de CI, comparándolo con el árbol root-owned instalado mediante la función existente. Publicar `installation.json` de forma atómica y protegida. Acreditar cuenta y pin SSH exclusivos, sin shell genérica, SQL, sudo general ni Docker socket, y mantener intacto el listener compartido. | Artefacto CI caducado o no acreditado, instalación parcial, identidad de host o aislamiento dudosos. El ZIP de cuarentena S47/S48 era una transferencia inerte y queda fuera del circuito V2. Su historial permanece en los runs originales. Esta retirada no afecta al stage de H1 de §12. |
| 5. Habilitar el primer ensayo | Instalador y propietario verifican los resultados materiales anteriores, el receptor HTTPS autenticado y la configuración efectiva de `sabora-live` en la rama protegida. | Activar `SABORA_RELEASE_AGENT_READY=explicitly-provisioned-v2` únicamente con esas pruebas. Preparar acceso restringido a datos ficticios. | Falta evidencia del host, de SQL, provisión, SSH, Environment o alerta. La variable no acredita por sí sola el cumplimiento. |

Para derivar el inventario en la etapa 4, la función `deriveControllerInstallationManifestV2({sourceSha, approvedArtifactBytes})` recibe el SHA del run acreditado y los bytes del manifiesto **obtenido de CI**. El instalador conserva ese origen al comparar. El controlador y el instalador comparten el cotejo del árbol, propietarios, fuentes, Node, lanzadores, Compose y herramientas. La verificación root exigida en cada ejecución revisa el manifiesto protegido, la configuración, rutas y los digests vivos antes de recibir la operación. La derivación solo forma el manifiesto. La revisión de custodia y la publicación root requieren su autorización. El acceso administrativo, las ACL y la segregación de red se verifican materialmente.

Para un mantenimiento autorizado se aplica el mismo cotejo con las fuentes certificadas del cambio. Suspender releases durante la intervención y comprobar ausencia de ejecución activa, locks o journal sin conciliar. Conservar recibos, historial y consumo. Tras publicar la instalación y verificar la ruta estable, restablecer admisión solo con las puertas de la etapa 5 que correspondan. Una operación de aplicación con cambios de Compose exige que los nuevos archivos estén previamente admitidos por la instalación. El artefacto preparado en S59 sigue siendo de ingeniería.

## Por release y después del primer ensayo

| Etapa | Responsable y precondición | Acción y salida verificable | STOP |
|---|---|---|---|
| 6. Solicitar | Propietario. SHA admitido, modo aplicable y etapas materiales cumplidas. | Abrir exactamente `[sabora] release deploy <SHA40>` con cuerpo vacío o usar `workflow_dispatch` en `main` como propietario. Cualquiera materializa una sola solicitud. Actions valida actor, Issue vivo cuando corresponde, SHA, CI y paquete. Después de `sabora-live`, revalida el Issue, CI, checkout, protección y HEAD vivo. El modo opcional `plan` inspecciona CI sin SSH. | Identidad, SHA, permisos, artefacto o controles anteriores no acreditados. El puente de Issues solo solicita. |
| 7. Aplicar y verificar | Workflow protegido y controlador V2. | Usar el emisor unificado con pin exclusivo y comando forzado. El controlador comprueba recibos admitidos, aislamiento, ámbito ficticio de un solo uso, imágenes, Compose, redes, montajes y los tres servicios Sabora. Persiste consumo y resultado por operación. Solo declara `healthy` tras readiness, ambos HTTPS, alerta autenticada correlacionada y aislamiento posterior. El workflow valida operación, SHA y autorización y publica `sabora-release-result`. | Ante fallo o respuesta inválida, conservar el run y cotejar la autorización en el journal del host y el runtime Sabora antes de adoptar otra decisión. Nunca reutilizar la autorización ni limpiar el ledger. |
| 8. Aceptar el ensayo | Propietario y responsables de aceptación, después de la etapa 7. | Ejecutar AP-01..09 de Auth, dos PWA y aceptación humana según la decisión de calendario. Registrar resultados separados de `healthy`. | Un PASS del laboratorio o del controlador deja abierta la aceptación alojada y visual. |
| 9. Admitir uso y operación ordinarios | Propietario. Recuperación ordinaria, backup externo y restore comprobado y aceptación de uso real. | Aplicar la decisión específica de admisión ordinaria cuando exista. El rollback conserva el mismo workflow y SSH y solo puede dirigirse a una versión Sabora `healthy` retenida. | El candidato V2 conserva STOP para un segundo release y cualquier rollback ordinario bajo la excepción genesis. La prueba positiva de rollback de aplicación usa el circuito histórico del laboratorio. El rollback de aplicación carece de autoridad para revertir SQL. |

El patrón estático de Fleetia consiste en solicitud exacta, CI, ejecución gobernada y comprobación final. Sabora conserva su propio perímetro y ámbitos exclusivos de operación. Los jobs de release no se conectan a Gateway.

### Conciliación offline del delta

Usar los archivos de proyección generados por una observación DBA de solo lectura ya autorizada. Mantener el orden y las columnas de `applied_migrations` y `applied_h1_delta`, versión u ordinal, nombre, SHA256 y `application_count`. Representar ausencia de tabla por `null` únicamente si esa observación la acredita. Ejecutar `node scripts/ops/sabora-s55-h1-delta.mjs reconcile <genesis.json> <delta.json> <directorio-de-intentos>`. Lee los archivos y coteja los nombres de intento ya existentes. La comprobación de filas usa el mismo contrato exacto que el verificador de recibos.

| Resultado | Interpretación |
|---|---|
| `no-delta-observed` | La observación muestra las 103 genesis exactas y tabla delta ausente. |
| `uncertain-stop` | Ausencia con intento o resultado conocido. Conciliar antes de cualquier otra acción. |
| `partial-stop` | Prefijo del delta incompleto y exacto. Conservar evidencia y detener. |
| `complete-verify-existing-receipt` | 15 filas exactas. Verificar el recibo protegido de origen y su SHA, clúster/TLS, procedencia y catálogo por el circuito vigente. |
| `inconsistent` | Ledger genesis o delta divergente. STOP y conciliación. |

El resultado es informativo, siempre `executionAuthorized:false`. Si falta un recibo, se preserva el estado incierto. La clasificación no emite recibos ni reconstruye autorización.

## Inventario medido

Base `8cc3f0b2`, S58 `1d24cd6d` y candidato S59. Los conteos de bootstrap corresponden a opciones de cuarentena disponibles en el código anterior. La cuarentena ya era prescindible para V2 y la reducción mide su retirada efectiva.

| Medida | Base | S58 | S59 |
|---|---:|---:|---:|
| Solicitudes humanas por release | 1 | 1 | 1 |
| Solicitudes posibles para transferir el ZIP de cuarentena antes de instalar, Issue o manual | 2 | 2 | 0 |
| Etapas materiales de autorización inicial, delta, provisión, ROOT, instalación y primer release | 5 | 5 | 5 |
| CLI emisores invocados en los jobs de release, deploy y rollback | 2 | 1 | 1 |
| CLI auxiliares operativos retirados en S59, transporte/verificador de cuarentena y firmador V1 | 3 | 3 | 0 |
| Invocaciones para comprobar estado vivo de `main` después del Environment, Git y API | 2 | 2 | 1 |
| Workflows en el circuito de solicitud y ejecución de release + cuarentena, con el puente | 3 | 3 | 2 |
| Workflow mutador de aplicación / controlador instalado admitido | 1 / 1 | 1 / 1 | 1 / 1 |
| Recolectores V2 de hashes del árbol y ejecutables, preparación y ejecución | 2 | 2 | 1 compartido |
| Captura manual del JSON de SSH para conservarlo en el run | 1 | 0 | 0 |
| Contratos activos de autorización, inventario de instalación y resultado de controlador V2 | 3 | 3 | 3 |
| Formatos de acuse de cuarentena utilizables | 1 | 1 | 0 |
| Dependencia de cuarentena, Environment / secretos / huellas / artefacto histórico | 1 / 2 / 2 / 1 | 1 / 2 / 2 / 1 | 0 / 0 / 0 / 0 |
| Vías de escritura del delta / nuevas vías DBA | 1 / 0 | 1 / 0 | 1 / 0 |
| Dependencia Gateway de la ejecución release | 0 | 0 | 0 |

Las cinco etapas autorizadas protegen mutaciones y ámbitos diferentes. Configuración inicial requiere protección de rama, un Environment, una identidad SSH exclusiva con pin, disponibilidad de los artefactos del SHA, instalación con rutas y tools aprobados y receptor autenticado. Cada release conserva su solicitud y el journal automático. Cada mantenimiento repite la verificación del contenido cambiado y del estado previo. Los recibos originales de DB, Auth y provisión protegen commits, sujetos y custodia diferentes. Se conservan en su origen. Los metadatos GitHub y VPS del bootstrap retirado quedan fuera de este cambio de repositorio.

## Dictámenes separados

| Dictamen | Estado |
|---|---|
| Integración de código | Candidato S59 para revisión independiente. El PR registra CI exacta y omisiones. |
| Admisión DBA | NO-GO. R4, canal legítimo, aislamiento, TLS/pin y exclusión DDL pendientes de acreditación para el SHA final. |
| Provisión H1 | NO-GO. Custodia efectiva §11 y R6 pendientes, con delta admitido y vínculo §12 todavía por acreditar. |
| Primer despliegue ficticio | NO-GO. Instalación V2, `sabora-live`, credenciales y pin, aislamiento, recibos SQL/provisión, alerta y autorización material por acreditar. AP-01..09 se realizan después del arranque. |
| Operación ordinaria y uso real | NO-GO. Recuperación y rollback ordinarios, restore y aceptación de uso real pendientes. |
