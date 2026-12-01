# CartaViva / Sabora — continuidad de la sesión 56 (30-11-2026)

> CONTINUIDAD, no normativa, autorización ni aceptación. La normativa integrada en main prevalece; una adenda candidata no equivale a norma integrada. Solo jdlc86/CartaViva, un restaurante, dos PWA. Fleetia y cualquier otro proyecto del VPS quedan fuera del ámbito. Prioridad: cerrar el primer despliegue funcional ficticio por V2 sin añadir infraestructura ni repetir trabajos acreditados.

## S56-01 — Apertura y corte verificable

El propietario solicita leer S55 y crear S56. Se conserva S55 como historial y se abre esta continuidad en el [Draft #95 existente](https://github.com/jdlc86/CartaViva/pull/95), sin crear rama ni PR adicional. Referencia inmutable: [S55 hasta S55-40](https://github.com/jdlc86/CartaViva/blob/51841a4079788304eadb89d29ccc3a5e46f20a70/docs/handoffs/SESSION_55_HANDOFF_2026-11-27.md). Se consultaron las versiones en main, docs/s55-dba-operational-handoff y la rama R5. La versión R5 contiene S55-38/39/40, posteriores al corte de main S55-29; existe un salto de numeración S55-30..37 en ese archivo, no se reconstruyen ni se inventan entradas. Para el estado posterior a R3 usar el acta R4 y los informes vinculados.

Consulta directa de GitHub al abrir S56:
- main: [b986008e85cc551055a88e33ffbc8d8e217d4923](https://github.com/jdlc86/CartaViva/commit/b986008e85cc551055a88e33ffbc8d8e217d4923), coincide con la base del PR #95.
- [PR #92](https://github.com/jdlc86/CartaViva/pull/92): cerrado y fusionado; HEAD histórico 18d74df0e1f586c5dc7aea117c3d25bad3c3dd6d. R3 GO técnico de integración como candidato para ensayo ficticio, no autorización operativa. No reabrir ni repetir sus desarrollos sin regresión demostrada.
- PR #95 abierto, Draft, no fusionado, mergeable según metadatos (no aprobación); rama fix/sabora-s55-h1-private-provision-r5, HEAD funcional previo a este documento [51841a4079788304eadb89d29ccc3a5e46f20a70](https://github.com/jdlc86/CartaViva/commit/51841a4079788304eadb89d29ccc3a5e46f20a70).
- [Informe R5 exacto](https://github.com/jdlc86/CartaViva/blob/51841a4079788304eadb89d29ccc3a5e46f20a70/docs/reviews/SABORA_S55_H1_PRIVATE_PROVISION_R5_2026-11-30.md): GO técnico para revisión de integración; NO-GO operativo. La revisión es del autor; independencia no acreditada.

## S56-02 — Evidencia CI comprobada en GitHub

Corte R5 51841a4079788304eadb89d29ccc3a5e46f20a70: cinco jobs aplicables SUCCESS, dos SKIPPED. Se consultaron los resultados de los jobs de Actions, no se ejecutaron pruebas nuevas ni se releyeron logs completos. No contar ejecuciones repetidas de cobertura UI como controles adicionales.

| Control | Resultado | Evidencia |
| --- | --- | --- |
| H6 validate | PASS | [job](https://github.com/jdlc86/CartaViva/actions/runs/46499987719/job/142135047888) |
| web-publication V2 | PASS | [job](https://github.com/jdlc86/CartaViva/actions/runs/46499987719/job/142135048380) |
| Bootstrap PG17 | PASS | [job](https://github.com/jdlc86/CartaViva/actions/runs/46499987584/job/142135047603) |
| CV005 DBA no-superusuario | PASS | [job](https://github.com/jdlc86/CartaViva/actions/runs/46499987681/job/142135048070) |
| functional-ui-gate | PASS | [job](https://github.com/jdlc86/CartaViva/actions/runs/46499987523/job/142135047298) |
| CV005+B2 opt-in | SKIPPED | [job](https://github.com/jdlc86/CartaViva/actions/runs/46499987845/job/142135129066) |
| Aceptación visual final | SKIPPED | [job](https://github.com/jdlc86/CartaViva/actions/runs/46499987523/job/142135049669) |

El cuerpo del PR acredita el ensayo con DBA no-superusuario, nueve LOGIN autenticados por SCRAM, seis HMAC transportados por Bind, rollback, pérdida de confirmación tras COMMIT, denegación de replay y registros de auditoría sin valores sintéticos. Informa árbol probado 0c92089347a21b7aba328a8b428762da8843dd51 y commit automático 8a10e98462324da76199c807e7ac1b7707538215; no se recalculó el árbol en esta apertura. El nuevo commit de continuidad es documental y puede disparar CI: verificar sus propios checks antes de integrar, sin heredar automáticamente los resultados.

## S56-03 — Estado operativo de partida (R4, no reinspeccionado)

Fuente: [acta única R4 del PR #92](https://github.com/jdlc86/CartaViva/pull/92#issuecomment-7288359232), continuidad S55-38/39/40 e informe R5. Main b986008e tiene CI y plan V2 aprobados según R4. La conciliación de lectura de RESTAURANTE informó:

| Elemento | Estado de partida |
| --- | --- |
| Genesis 103 migraciones | Aplicadas una vez; preservar ledger y recibo original |
| 23 LOGIN Sabora | Existentes |
| Sujeto Auth inicial | Uno preparado; cero personal y cero titulares |
| Stage inicial | 27 archivos privados conservados según R4 |
| Delta H1 | 15 SQL, NOT RUN |
| Provisión H1 | 9 LOGIN adicionales y 6 firmantes, NOT RUN |
| Perfil efectivo de logs del proveedor | NOT RUN para requisitos R5 |
| Preflight 32 conexiones/HMAC | NOT RUN |
| Primer arranque ficticio | NO-GO operativo |
| Auth alojado AP-01..09, Resend real, dispositivos físicos | NOT RUN; calendario según V2 y autorizaciones correspondientes |
| Aceptación funcional y visual de ambas PWA | Pendiente del propietario |

Identidades de integridad informadas por R5: árbol genesis 634d7e863554ba4d5704275164abbd30213d16b7; manifiesto de los 15 SQL del delta f9cfffdcbadc0599797484e4c30db987b31acf4335a64818ef7a0ac0c3925eeb. No recalculados aquí. No se repite genesis, no se eliminan ni reetiquetan recibos, no se regenera el stage a ciegas ni se crean identidades redundantes.

## S56-04 — Bloqueo concreto R5 y límites

La adaptación aprobada por el propietario en S55-39 usa SCRAM calculado en custodia, parámetros Bind para los HMAC y comprobación de la política efectiva de logging antes de enviar secretos, manteniendo auditoría, transacción y ACL. La [adenda V2 §11 candidata](https://github.com/jdlc86/CartaViva/blob/51841a4079788304eadb89d29ccc3a5e46f20a70/docs/architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md) aún no está integrada. La evidencia de laboratorio no acredita la configuración, hooks, acceso, retención ni exportaciones de logs de Supabase alojado. Verificar por canal admitido, mediante metadatos y evidencia sintética autorizada; no extraer logs históricos con posibles secretos. Si no se acredita el perfil, STOP de provisión, sin apagar auditoría ni eludir controles.

El delta no contiene los secretos de provisión y tiene autorización/canal independientes: puede avanzar en el SHA original b986008e si se acredita una nueva ventana DBA con exclusión efectiva y el canal autorizado, sin sortear el bloqueo de herramientas descrito en R4. No confundir la posibilidad técnica con autorización actual.

El vínculo R5 propuesto es exclusivo de provisión y exige aprobación específica, digests exactos de genesis/delta/stage/inventario/ROOT y destino limpio aprobado en main; conserva los recibos originales. No extiende automáticamente la admisión del controlador V2 ni la emisión de concesión ROOT. Antes de activar con un SHA nuevo, verificar la compatibilidad de esas referencias sin reetiquetar recibos. La aprobación previa de genesis V2 §9 no se extrapola al delta ni al nuevo vínculo. No se da por aprobado ese mecanismo.

## S56-05 — Orden de cierre propuesto, sin nuevos circuitos

1. Revisar R5 de forma diferencial, preferentemente independiente; limitar cambios a bloqueos demostrados. Comprobar CI del HEAD exacto y solicitar autorización de integración cuando proceda. No abrir otro PR por esta continuidad.
2. En paralelo si existe autorización y canal admitido, resolver las dos puertas reales independientes: ventana de exclusión DBA para el delta y evidencia de política efectiva de logs para la provisión. Mantener el SHA y los recibos originales del delta si se ejecuta en b986008e. Conciliar de solo lectura ante resultado incierto, nunca reintentar a ciegas.
3. Aprobar explícitamente el vínculo si resulta necesario, integrar el candidato autorizado y comprobar la CI/artefactos del SHA final de main y la compatibilidad de recibos en el controlador y emisión ROOT. Usar el mismo procedimiento V2 y operador S51; completar delta si sigue pendiente, provisionar 9 LOGIN/6 firmantes y verificar 32 conexiones/HMAC, sin reprovisionar las existentes.
4. Cerrar las puertas operativas V2 restantes: controlador, receptor durable de alertas y acuse, egress, redes/aislamiento absoluto, TLS y credenciales/Environment exclusivos de Sabora; reutilizar pruebas y recibos válidos, no añadir infraestructura. Obtener autorización de activación del SHA final. Comprobar /ready y ambas PWA por HTTPS tras el arranque.
5. Validar ROOT/primer ADMIN, Auth alojado AP-01..09, Resend, dispositivos físicos y recorridos funcionales/visuales de ambas PWA conforme a normativa. La aceptación corresponde al propietario. Para el primer ensayo conservar ámbito testDataOnly=true, realUsersAllowed=false, backupPerformed=false y restorePerformed=false, y la excepción exacta V2 §§7–10. No declarar GO para uso real.

Estas son prioridades propuestas, no cambios normativos ni nuevas puertas. No dar por cerrado H1-A (reconciliación remota incierta, retención en parada total y aceptación alojada mantienen sus límites documentados) ni H2 por el merge de R3 o por CI verde.

## S56-06 — Referencias obligatorias y dictamen de apertura

Antes de implementar o intervenir, leer normativa vigente y contrastar candidatos: [AGENTS](../../AGENTS.md), [RF](../REQUISITOS_FUNCIONALES.md), [NF](../architecture/SABORA_FUNCTIONAL_CONTRACT_CONSOLIDATED_V1.md), [contrato visual](../DESIGN_SYSTEM_CONTRACT.md), [estilo aprobado](../design/APPROVED_VISUAL_STYLE_AUDIT_V1.md), [home](../design/screens/SABORA_HOME_IMPLEMENTATION_V1.md), [aprobaciones](../design/APPROVAL_REGISTER.md), [gate visual](../design/VISUAL_CONTROL_GATE.md), [matriz](../design/FUNCTIONAL_UI_COVERAGE.json), [tablero](../tracking/SABORA_LIVE_PROJECT_TRACKER.md), [ROOT/ADMIN](../architecture/SABORA_ROOT_ADMIN_SINGLE_WRITER_CONTRACT.md), [ciclo personal](../security/SABORA_STAFF_IDENTITY_LIFECYCLE_V1.md), [V2](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md), [autorización](../SABORA_AUTHORIZATION_GATE.md), [encargo S55 R5](../assignments/CODEX_S55_H1_INTEGRATED_CLOSURE_2026-11-27.md). Antes de utilizar Antigravity leer íntegramente [guía](../integrations/SABORA_ANTIGRAVITY_FUTURE_SESSIONS_GUIDE_V1.md) y [puente](../integrations/SABORA_ANTIGRAVITY_GITHUB_TASK_BRIDGE_V2.md).

**Dictamen:** R5 GO técnico para revisión de integración, no merge autorizado por esta apertura. Primer despliegue y uso real NO-GO operativo. Solo consulta de documentación, metadatos y resultados CI de GitHub y creación de continuidad en la rama existente; no auditoría independiente, no prueba nueva, no cambio de código, normativa, tablero, matriz, main, secretos, SQL/Auth/Resend real, VPS ni Fleetia. No se concede autorización de ninguna operación real. Actualizar S56 con hitos completos, SHA exactos, evidencias y separación entre implementación, pruebas ejecutadas, validación técnica y aceptación.


## S56-07 — Diagnóstico del bloqueo de admisión Gateway (30-11-2026)

A petición del propietario se contrastan [S55-36](https://github.com/jdlc86/CartaViva/pull/92#issuecomment-7276663705) y [acta R4/S55-38](https://github.com/jdlc86/CartaViva/pull/92#issuecomment-7288359232). La sesión anterior registró el mensaje «Esta llamada a la herramienta se ha bloqueado por los controles de seguridad de OpenAI. No proporciona el motivo específico». No se dispone de identificador de solicitud rechazada ni diagnóstico interno de la plataforma.

Consulta directa de metadatos de dos jobs históricos exclusivos de Sabora: preflight job_01M8P2B1K600YVDDGBJFHX99Y6 SUCCESS/exit 0, finalizado 2026-11-30T11:09:52.000Z; limpieza job_01M8P2D2ZN00Y0442GXCC38X99 SUCCESS/exit 0, iniciado 2026-11-30T11:10:53.000Z. El intento rechazado quedó entre ambos según S55-36, sin job de aplicación. La consulta posterior de catálogo documentada en R4 acreditó 0/15 delta, 103 genesis, 23 LOGIN y ningún LOGIN H1. No se repite el preflight ni se consulta el catálogo vivo en S56-07. El stage H1 de 27 archivos nuevos, adicional al inventario previo de 27, quedó preparado según S55-36; no se regenera.

**Conclusión:** frontera del incidente localizada en la admisión de la llamada, no en un error de PostgreSQL, TLS, script ejecutado o job fallido de Gateway. Motivo interno exacto NO DETERMINADO. No hay evidencia de un bloqueo general de la cuenta Gateway ni de que el problema se deba a una instrucción concreta. No reenviar la operación rechazada ni cambiar su presentación o canal para evitar controles. Solicitar diagnóstico a soporte OpenAI con mensaje literal, fecha/intervalo UTC, conversación e identificadores de los jobs contiguos; sin credenciales ni datos de otros proyectos. La nueva ventana DBA y autorización aplicable siguen siendo precondiciones independientes. R5 resuelve otro riesgo; no desbloquea por sí mismo la llamada de delta.

Solo lectura de metadatos históricos y documentación; actualización exclusivamente documental en Draft #95. Sin nueva llamada mutante, prueba operativa, SQL, credenciales, despliegue, modificaciones al VPS o Fleetia. NO-GO operativo.


## S56-08 — Investigación del canal y compatibilidad real de R5 con RESTAURANTE (30-11-2026)

El propietario descarta depender del soporte de OpenAI como vía de resolución del proyecto. Se conserva S56-07 como acta histórica, pero no se deja el avance independiente sujeto a esa consulta. No se repite ni se redirige la operación de delta rechazada por controles de seguridad.

**Canal Gateway:** la sonda inocua S56 posterior a S56-07 ejecutó únicamente printf de un marcador sin sudo, secretos, SQL ni acceso a archivos del VPS, job job_01M8Q2TB4000GBDECG8Y72FQFN SUCCESS/exit 0. No acredita la admisión de una operación DBA. R4 identifica el rechazo previo a obtener un job, atribuido a OpenAI en el acta; no se dispone de respuesta original estructurada ni código de rechazo. Gateway documenta una capa propia de clasificación previa de comandos ([documentación](https://trygateway.sh/docs/gateway-classifier)). No se demuestra cuál regla se activó, ni un fallo de PostgreSQL, TLS, credenciales o script. La sonda no habilita a reproducir la llamada rechazada ni a cambiar de canal para eludirla.

**Hallazgo independiente R5:** consulta de solo lectura y exclusivamente de configuración pública de sesión mediante el conector del proyecto RESTAURANTE, sin acceder a valores de credenciales, logs históricos ni registros de usuarios. PostgreSQL 17.11 devuelve:

| Parámetro | Observado | Exigencia guard R5 |
| --- | --- | --- |
| log_destination | csvlog (configuration file, sighup) | stderr exacto |
| log_error_verbosity | default (default, superuser) | terse |
| log_parameter_max_length | -1 (default, superuser) | 0 |
| auto_explain.log_min_duration | 10000 (configuration file, superuser) | -1 o ajuste ausente |
| log_statement | ddl | ddl/mod/all |
| log_min_messages | warning | warning/error |
| log_parameter_max_length_on_error | 0 | 0 |
| debug_print_parse/rewritten/plan | off/off/off | off/off/off |
| pgaudit.log | none | none |
| pg_stat_statements.track | top | none/top |

La consulta no acredita identidad/verify-full ni ajustes efectivos de la sesión DBA directa. No se ejecutó el guard contra la base real. La discrepancia de log_destination es especialmente significativa por su contexto sighup, no ajustable por sesión ordinaria. En el SHA R5 51841a4079788304eadb89d29ccc3a5e46f20a70, [guard del constructor](https://github.com/jdlc86/CartaViva/blob/51841a4079788304eadb89d29ccc3a5e46f20a70/scripts/ops/sabora-s55-h1-runtime-provision.mjs#L120-L137) rechaza expresamente estos cuatro valores con sabora_h1_provision_log_policy_denied antes de transmitir parámetros de provisión, si se reproducen en la conexión operativa. El laboratorio R5 PASS no acredita compatibilidad de Supabase alojado. No declarar R5 listo para provisión real.

[Configuración admitida Supabase](https://supabase.com/docs/guides/database/custom-postgres-config) no enumera log_destination entre los ajustes documentados de CLI/rol; no se acredita un mecanismo soportado para cambiarlo. [PostgreSQL 17 logging](https://www.postgresql.org/docs/17/runtime-config-logging.html) incluye contexto, consulta interna y detalle en CSV. [Guía Supabase de credenciales y logs](https://supabase.com/kb/troubleshooting/provisioning-credentials-without-log-exposure) advierte sobre redacción insuficiente en fallos; [Log Drains](https://supabase.com/docs/guides/observability/log-drains) implica verificar destinos externos y accesos. El índice changelog.md no fue recuperable; no se infiere ausencia de cambios.

**Siguiente trabajo resoluble independiente (propuesta, no aprobación):** revisar en el Draft #95 la compatibilidad de R5 con el perfil alojado observado, reproducirlo en PG17 desechable con datos sintéticos, incluyendo CSV, parámetros, consultas internas, errores, rollback, pérdida de confirmación y auditoría. Evaluar primero si existe una adaptación mínima que preserve las garantías de custodia y la auditoría; no limitarse a aceptar csvlog en el guard ni relajar logging global. Si no se acredita solución, STOP de provisión. Mantener el rechazo de la llamada de delta como incidente de admisión separado; no diseñar un mecanismo para sortearlo. No nuevas infraestructuras ni PRs; revisar compatibilidad de recibos en el mismo bloque si procede. La prueba de laboratorio no sustituirá la evidencia efectiva de la sesión DBA y política del proveedor. NO-GO operativo.

Sin cambio de código, configuración, credenciales, base operativa (solo SELECT de metadatos de configuración), VPS, main ni Fleetia. No auditoría independiente ni nueva prueba PG17 en este corte; la sonda histórica y los resultados de CI se registran con su alcance exacto.


## S56-09 — Encargo R6 a Codex (30-11-2026)

A petición del propietario se publica el [encargo R6](https://github.com/jdlc86/CartaViva/blob/e7d54084e040070a9fb2680ebb42e62aed4a8f87/docs/assignments/CODEX_S55_H1_INTEGRATED_CLOSURE_2026-11-27.md#r6--compatibilidad-de-la-provisión-privada-con-supabase-alojado-30-11-2026) en el documento de encargos existente y el mismo Draft #95. Objetivo: reproducir el perfil de logs observado en S56-08, evaluar viabilidad con DBA NOSUPERUSER y material sintético, implementar adaptación mínima solo si conserva auditoría/custodia y acreditar la provisión integrada o demostrar imposibilidad concreta. Preservar genesis, delta, stage, ROOT, recibos y V2; resolver compatibilidad de referencias sin ampliar excepciones genéricas. Un único bloque de código/pruebas/informe, sin infraestructura o PR adicional. No se asigna a R6 ejecutar el delta bloqueado ni alterar controles de plataforma. No depender de soporte de OpenAI para trabajo independiente.

Esta publicación prepara el encargo para que el propietario lo traslade a Codex; no inicia una ejecución de Codex ni acredita implementación/pruebas R6. No se modifica normativa, código, main, Supabase, VPS ni Fleetia. CI del nuevo HEAD documental no acreditada. NO-GO operativo.


## S56-10 — Revisión documental de viabilidad tras rechazo R6 (30-11-2026)

El propietario informa que Codex rechazó el encargo R6 por ciberseguridad, con mensaje genérico. No se dispone de motivo concreto, identificador de solicitud ni evidencia de que se iniciara ejecución. R6 queda NOT RUN; no reformular ni reenviar la operación rechazada para superar controles. El propietario solicita continuar exclusivamente con revisión técnica no operativa.

**Hallazgo confirmado por documentación oficial:** [Supabase KB sobre custodia de credenciales](https://supabase.com/kb/troubleshooting/provisioning-credentials-without-log-exposure) indica que log_error_verbosity no puede cambiarse en proyectos gestionados. [PostgreSQL 17, §19.8](https://www.postgresql.org/docs/17/runtime-config-logging.html) establece que log_destination se configura en el servidor, no en una sesión ordinaria. [Configuración soportada Supabase](https://supabase.com/docs/guides/database/custom-postgres-config) no incluye log_destination en su listado consultado. Esto confirma la incompatibilidad del guard actual de R5 con los valores csvlog/default observados en S56-08, si se mantienen en la sesión operativa. No demuestra que toda solución compatible con el proveedor sea imposible. No se propone cambiar ajustes globales ni rebajar el guard.

**Normativa:** releída la decisión candidata V2 §11 en el corte R5 51841a4079788304eadb89d29ccc3a5e46f20a70. Exige protección de los valores sensibles, auditoría, evidencia de laboratorio y del proveedor, incluidos acceso, redacción, retención y exportaciones; no permite asumir que el cifrado en tránsito o la ausencia de usuarios satisfagan esa condición. STOP de provisión si falta acreditación. No modificar esta decisión desde continuidad.

**Pendiente administrativo independiente:** comprobar, exclusivamente mediante metadatos de configuración y sin descargar registros ni revelar valores, plan/retención efectiva, roles autorizados de la organización/proyecto y destinos de Log Drains, si existen. Referencias: [Logs in Studio](https://supabase.com/docs/guides/observability/logs), [Log Drains](https://supabase.com/docs/guides/observability/log-drains), [Access Control](https://supabase.com/docs/guides/platform/access-control). La retención y ausencia de exportaciones no prueban redacción de valores ni bastan para declarar GO. No se inspeccionaron estos metadatos de la cuenta en S56-10. La recuperación de changelog.md falló por tipo de contenido; no se infiere ausencia de cambios.

**Dictamen:** NO-GO operativo; R5 conserva evidencia de laboratorio en su perfil original pero no acredita compatibilidad alojada. R6 NOT RUN. El incidente de admisión del delta sigue independiente. No se identificó un procedimiento nuevo demostrado que satisfaga §11 en este proveedor. No depender de soporte OpenAI ni reintentar operaciones rechazadas. Revisión exclusivamente documental, sin ejecutar SQL, pruebas nuevas, acceder a credenciales, cambiar código, main, Supabase, VPS ni Fleetia. Se conserva Draft #95.


## S56-11 — Verificación administrativa del plan y alcance de logs (30-11-2026)

Consulta de metadatos mediante get_project y get_organization del conector RESTAURANTE: proyecto ACTIVE_HEALTHY, región eu-central-1, PostgreSQL 17.11, organización con plan Free (tier_free). [Logs in Studio](https://supabase.com/docs/guides/observability/logs) documenta retención ordinaria accesible de un día para API y base de datos en Free; [Log Drains](https://supabase.com/docs/guides/observability/log-drains) limita esa prestación a Pro/Team/Enterprise. Se confirma plan, no la eliminación física de registros ni ausencia histórica de copias/exportaciones; no se consultó contenido de logs. [Access Control](https://supabase.com/docs/guides/platform/access-control) documenta roles de organización y alcance de proyecto. El conector disponible no expone listado de miembros ni configuración efectiva de drains; pendiente cotejar Team en panel de la organización, sin datos personales en evidencias, y configuración de Log Drains, si visible. No se afirma exclusividad de acceso ni ausencia de otras copias. No se necesita contratar otro plan para esta comprobación. La evidencia administrativa reduce incertidumbre pero no acredita redacción ni compatibilidad del guard R5. R6 NOT RUN y NO-GO operativo permanecen. Sin SQL, logs históricos, credenciales, cambios de configuración, código, VPS, main ni Fleetia.


## S56-12 — Confirmación de miembros de la organización (30-11-2026)

El propietario confirma que la organización RESTAURANTE tiene un único miembro. Evidencia declarada por el propietario tras solicitud de comprobación del apartado Team; no verificada independientemente mediante API. No se publica la dirección de correo. Junto al plan Free confirmado en S56-11, la retención ordinaria accesible de un día y la no inclusión de Log Drains, reduce el riesgo de acceso por otros miembros de la organización. No acredita exclusión del personal autorizado del proveedor, integraciones o copias externas, eliminación física ni redacción efectiva de información sensible. Tampoco resuelve la incompatibilidad del guard R5 con el perfil alojado. No se modifica la decisión candidata V2 §11 ni se acepta riesgo residual adicional por inferencia. R6 NOT RUN, provisión y primer despliegue NO-GO operativo. Actualización documental exclusiva del Draft #95; sin operaciones sobre base, registros, credenciales, VPS, main o Fleetia.


## S56-13 — Refuerzo CV005 y revisión independiente R7 (30-11-2026)

Candidato funcional b093f0d81b536cac8c5c542a993fb20b4258c7f4, base main b986008e85cc551055a88e33ffbc8d8e217d4923; encargo R7 en c707e19805c772ffeeae0851404ddea7b09effd2. Se añadió guarda global de atributos, membresías y CREATE residual al inicio y antes/después de cada COMMIT del delta, con preservación por OID/nombre de los LOGIN iniciales. [Acta CI](https://github.com/jdlc86/CartaViva/pull/95#issuecomment-7293661164). Codex publicó [revisión R7](https://github.com/jdlc86/CartaViva/pull/95#issuecomment-6121754966) anclada al candidato. Dictamen NO-GO de integración y operativo. La cuenta autorizada coincide con la del autor, por lo que la revisión quedó como comentario, no aprobación formal de GitHub.

Hallazgos R7: P1 admisión CV005 no verifica inventario exacto de 23 LOGIN autorizados y acepta cualquier grantor superusuario; P1 transición de evidencias incompleta, pues el delta aún no existe y el vínculo de provisión R5 exige el recibo del SHA origen, mientras V2 y emisión ROOT exigen evidencias del SHA final; P1 operativo perfil alojado de registros incompatible con R5 si se reproduce en sesión DBA directa, R6 NOT RUN; P2 filtros del workflow PG17 omiten entradas H1 relevantes. Verificados por R7 los 118 blobs SQL, 15 COMMIT y 31 guardas; 5/5 controles aplicables PASS en el candidato, [PG17](https://github.com/jdlc86/CartaViva/actions/runs/46519071264/job/142202574444) con rollback negativo, replay y provisión sintética; Codex informa 11 PASS y 2 omitidas por Windows en suites focalizadas. CV005+B2 y aceptación visual SKIPPED. No equivalen a validación alojada.

Siguiente decisión propuesta, no aprobada por esta nota: conservar stage y evidencia Auth del SHA origen, delta nuevo registrado una sola vez en el SHA final autorizado, provisión y emisión ROOT coherentes con ese SHA y vinculación estricta de evidencias históricas por digests, identidad de clúster, manifiestos, ledgers y sujeto ROOT, común a los consumidores necesarios. No crear recibos inexistentes ni modificar recibos previos. Requiere aprobación normativa específica, pruebas integradoras y revisión. Corregir admisión CV005 y filtros CI como un bloque de ingeniería sin abrir otro PR. Custodia alojada continúa como puerta separada; no reducir controles ni repetir la operación rechazada. No se realizó merge, SQL real, provisión, despliegue ni acceso a Fleetia. Esta nota registra contexto, no modifica requisitos normativos.


## S56-14 — Decisión de transición H1 y encargo R8 (30-11-2026)

El propietario aprueba («Adelante») la propuesta de S56-13 de conservar las evidencias históricas y registrar nuevas etapas bajo el SHA definitivo. La decisión normativa candidata se incorpora en [V2 §12](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md#12-decisión-s56--continuidad-de-evidencias-h1-hasta-el-primer-sha-definitivo). No implica autorización operativa ni aprobación de los digests futuros. Encargo [R8](../assignments/CODEX_S55_H1_INTEGRATED_CLOSURE_2026-11-27.md#r8--cierre-conjunto-de-los-hallazgos-de-integración-r7-30-11-2026) para resolver juntos los dos P1 de integración y el P2 de CI de R7, con datos sintéticos, sin modificar los 118 SQL ni la custodia §11. El inventario físico de los 23 LOGIN es privado; el módulo público describe puestos de conexión y no permite inferir nombres. La corrección debe exigir evidencia autorizada, no inventar nombres. V2 conserva recibo delta exacto del SHA final; la vinculación de stage/Auth históricos no debe convertirse en excepción genérica. Estado: diseño documentado y encargo preparado; implementación R8 y sus pruebas NOT RUN. R6 NOT RUN, NO-GO de integración y operativo vigentes. Sin código ni operaciones reales, sin merge o Fleetia.

## S56-15 — Candidato R8 verificado en laboratorio (01-12-2026)

El corte funcional `ba8fc6b6d427b69c378a99f95e32c48321a6d747` del Draft #95 verifica la admisión de los 23 LOGIN de S51 a partir del inventario histórico, limita la membresía de arranque a su grantor acreditado y comprueba catálogo/ownership/RLS antes de COMMIT. Provisión y ROOT comparten el vínculo V2 §12 con stage/Auth históricos y delta del SHA final. El controlador conserva los recibos de §§9 y 12 y su consumo de un solo uso. Filtros PG17 cubren entradas H1 en PR y push. [PG17 NOSUPERUSER](https://github.com/jdlc86/CartaViva/actions/runs/46593324533/job/142456250652) confirma los dos ledgers, rechazo de replay y concesión ROOT para el sujeto enlazado, con datos sintéticos.

La revisión independiente y la autorización de integración siguen separadas. Continúan pendientes la custodia alojada §11, los digests materiales, la ventana DBA y canal admitido, el aislamiento y las puertas de activación V2. R6 NOT RUN y primer despliegue NO-GO operativo. Se conservan las evidencias originales y el registro del rechazo anterior. Sin SQL real, provisión, emisión ROOT, merge ni despliegue. [Dictamen y evidencias por SHA](../reviews/SABORA_S55_H1_PRIVATE_PROVISION_R5_2026-11-30.md#r8--admisión-cv005-y-continuidad-hasta-el-sha-definitivo-01-12-2026) · [Tablero vivo](../tracking/SABORA_LIVE_PROJECT_TRACKER.md).


## S56-16 — Integración R8 y preflight de capacidades S51 (01-12-2026)

PR #95 integrado con autorización, main ca587c006b26e8018cf93478ca32fe5f49a594c3, árbol idéntico al candidato revisado. [Acta](https://github.com/jdlc86/CartaViva/pull/95#issuecomment-7307132849). CI main 5/5 PASS; [CI](https://github.com/jdlc86/CartaViva/actions/runs/46619452653). Usuario autoriza 15 SQL, no se ejecutaron. Lectura RESTAURANTE verificó 103/103 genesis, delta 0/15, 23 LOGIN, 0 atributos indebidos/owners LOGIN/CREATE residual, DBA postgres propietario de ledger y grantor supabase_admin OID 10. Hallazgo adicional: 22 relaciones exactas esperadas por modelo S51 aún no cotejadas individualmente con inventario privado; el catálogo muestra grantor postgres, ADMIN FALSE/SET TRUE/INHERIT FALSE, y 61 relaciones admin-only bootstrap (total 83). R8 rechazaría la clase de 22; fixture omitía esos grants. No cambiar catálogo para superar el guard. Propietario aprueba corregir admisión; nueva rama imprescindible porque #95 está fusionado. [Decisión V2 §12.1](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md#121-preservación-exacta-de-las-capacidades-s51-durante-el-delta-h1-01-12-2026) y [revisión S57](../reviews/SABORA_S55_H1_PRIVATE_PROVISION_R5_2026-11-30.md#s57--admisión-de-capacidades-runtime-históricas-s51-01-12-2026). Código candidato y pruebas pendientes de CI; sin merge, SQL real, VPS ni Fleetia. R6 NOT RUN, NO-GO operativo.

## S58 — Release V2 y preparación SQL independientes de Gateway

[Issue #97](https://github.com/jdlc86/CartaViva/issues/97), base main `8cc3f0b2` con CI 5/5, PR #96 integrado. El candidato conserva un workflow protegido y un controlador V2, consolida el envío de deploy/rollback, publica automáticamente el recibo validado del controlador y clasifica ledgers locales con el ejecutor delta existente. La propuesta §13 y el runbook reúnen puertas, estados y comparación antes/después. Configuración de Environment, instalación/mantenimiento material del controlador, admisión DBA R4, provisión §11 y primer despliegue siguen separados. Sin operación real, nuevo canal SQL ni recursos Fleetia. [Runbook y matriz S58](../runbooks/SABORA_S58_RELEASE_V2_RUNBOOK.md) · [Tablero vivo](../tracking/SABORA_LIVE_PROJECT_TRACKER.md).

## S58-02 — Recepción y contraste del cierre técnico de Codex (01-12-2026)

El propietario solicita actualizar seguimiento. [PR #98](https://github.com/jdlc86/CartaViva/pull/98) abierto, Draft, sin merge. Candidato de Codex `1d24cd6d01111a2f023bb9f9efc132d53d47dc46`, árbol e820cc8d2bca3f3ddeeb582b58a975e7cd6e4e8c, base/main 8cc3f0b22258cb06c8a44acb8bafec588ce5f444 (PR #96 integrado). GO técnico para revisión independiente, no GO merge; aún no se ha realizado dicha revisión.

**CI contrastada en GitHub para el candidato indicado:** cinco controles aplicables SUCCESS: [validate](https://github.com/jdlc86/CartaViva/actions/runs/46643160122/job/142627322399), [web-publication](https://github.com/jdlc86/CartaViva/actions/runs/46643160122/job/142627321989), [PG17 NOSUPERUSER](https://github.com/jdlc86/CartaViva/actions/runs/46643160126/job/142627322048), [generate-lockfile](https://github.com/jdlc86/CartaViva/actions/runs/46643160125/job/142627321605), [functional-ui-gate](https://github.com/jdlc86/CartaViva/actions/runs/46646308717/job/142638370437). [CV005+B2](https://github.com/jdlc86/CartaViva/actions/runs/46643160165/job/142627327858) y [aceptación visual final](https://github.com/jdlc86/CartaViva/actions/runs/46646308717/job/142638373124) SKIPPED. Codex informa 43/43 pruebas focalizadas; no reejecutadas en este corte. Según informe: SSH/Docker V2 desechables sin Gateway, readiness, dos HTTPS y alerta autenticada; PG17 no-superusuario con cadena 103+15, exclusión cooperativa, rollback pre-COMMIT, ledger parcial, replay rechazado y preservación de 23 LOGIN/22 capacidades. Se conservan 118 SQL y evidencias históricas. No equivale a validación alojada.

**Simplificación medida por el runbook:** emisores CLI 2→1; cuatro entradas V1 retiradas (4→0); captura manual del JSON de SSH 1→0; clasificación offline 0→1; workflows/controladores 1/1→1/1, solicitudes por release 1→1, uso de Gateway en workflow 0→0. No se crea otro servicio, workflow SQL, firmador ni expediente manual. La propuesta §13 reserva Gateway a diagnóstico no crítico; todavía candidata, no normativa integrada. La independencia material DBA y la instalación/mantenimiento del controlador no están acreditadas. La mejora es parcial: no afirmar que se ha simplificado o resuelto todo el circuito material.

**Estado operativo (última observación, no nueva consulta en este corte):** 103 genesis aplicadas exactamente una vez, 15 delta pendientes, ledger delta ausente. [Acta de conciliación](https://github.com/jdlc86/CartaViva/pull/96#issuecomment-7309878177). Admisión DBA NO-GO por R4; provisión H1 NO-GO por custodia §11 (R6 NOT RUN); primer despliegue NO-GO por instalación/mantenimiento V2, Environment sabora-live, aislamiento, evidencias SQL y autorización material; uso real NO-GO por recuperación ordinaria y aceptación. AP-01..09 alojados y aceptación visual conservan calendario aprobado del primer ensayo ficticio. No SQL, VPS, credenciales, despliegue, merge ni Fleetia en este corte.

**Siguiente paso:** revisión independiente integral en el mismo PR #98, foco en reducción de pasos, ausencia de regresiones, alcance SSH, recibo durable, clasificación offline y continuidad de evidencias. No abrir otro PR ni rediseñar sin defecto demostrado. Este commit solo modifica seguimiento; CI del nuevo HEAD se comprueba por separado. [Encargo](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7310052033) · [Runbook y matriz](../runbooks/SABORA_S58_RELEASE_V2_RUNBOOK.md) · [Tablero](../tracking/SABORA_LIVE_PROJECT_TRACKER.md).

## S59 — Candidato definitivo de simplificación para una sola revisión

Se conserva el Draft #98. Cuarentena inerte: dos entradas pasan a cero, se retiran un workflow y su infraestructura de código, el autor de release conserva una sola solicitud y hay un único controlador. Se elimina el firmador externo V1 y el router histórico sin consumidores de producción. El instalador compara artefacto original del SHA certificado contra archivos root-owned mediante la misma verificación de árbol y ejecutables que el controlador. Tras el Environment, una lectura viva valida HEAD y protección a la vez. PG17 conserva 103+15 SQL exactos, 23 LOGIN y 22 capacidades. La conciliación coteja el mismo ledger que el recibo protegido y conserva STOP ante incertidumbre. [Matriz de cambios, equivalencias y recorrido](../runbooks/SABORA_S58_RELEASE_V2_RUNBOOK.md) · [PR #98 y evidencia por SHA](https://github.com/jdlc86/CartaViva/pull/98).

Admisión DBA, provisión, primer despliegue y explotación permanecen NO-GO por condiciones separadas. R4 no tiene canal DBA legítimamente admitido. R6 NOT RUN por custodia efectiva §11 pendiente. Quedan por acreditar instalación, mantenimiento, aislamiento, `sabora-live`, recibos del SHA definitivo y alerta en el host. La recuperación ordinaria conserva su STOP y AP-01..09 siguen el calendario posterior aprobado. Sin SQL real, provisión, instalación, despliegue, merge ni contacto con recursos Fleetia. La revisión independiente del candidato sigue pendiente. [Mandato S59](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7312238952).

## S60 — Núcleo general de migraciones y propuesta de admisión

Base main `58ebe2c5ff8428092334a6a9fef94991b757f646` tras integrar #98. Genesis y H1 reutilizan el verificador de bytes, composición por versión y definición de la exclusión de sesión. El plan general exige prefijo aprobado y distingue tabla ausente, deriva, avance parcial y objetivo completo sin confirmación. PG17 desechable ensaya un lote inicial, continuación, competencia, fallo de COMMIT y conciliación sin emitir recibos. Se conservan 103+15 SQL, ledgers y guardas históricos, con release V2 al margen. [Contrato y evidencia](../architecture/SABORA_SAFE_MIGRATIONS_S60_CANDIDATE.md) · [Tablero](../tracking/SABORA_LIVE_PROJECT_TRACKER.md).

La sustitución de ubicación e identidad de §8 es candidata. R4 conserva su evidencia de ejecución rechazada. Falta acreditar el perfil DDL real, la admisión legítima del canal, identidad/TLS, custodia, exclusión y recuperación. NO-GO material y R6 NOT RUN. Sin SQL real, secretos, VPS, Fleetia, activación operativa, merge ni despliegue. [Mandato S60](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7315668147).

## S63 — Delta H1 aplicado y verificado en RESTAURANTE (01-12-2026)

**PASS material del delta concreto: 118/118 migraciones estructurales.** Main operativo `ac45fef46e076d8627e73407425fd3d225c53bf1`, CI 5/5 PASS. El propietario confirmó exclusión de cambios DDL/roles. Se utilizó el ejecutor histórico H1 con el núcleo S60 integrado, sin modificar las guardas. Preflight directo `job_01M8S89HMB00E044G4FAHEMAZM` PASS; ejecución única `job_01M8S8C4RE00PB1X059E0PWPZZ` SUCCESS, exit 0. La lectura independiente de PostgreSQL 17 confirmó genesis 103/103, delta 15/15, ambos digests canónicos esperados exactos, cero aplicaciones inválidas y 89/89 tablas Sabora con RLS habilitada y forzada. Verificación de custodia `job_01M8S8E0HZ00TJ79K2R9E073MH` PASS: recibo delta `09de4cc8d3f83171f80e6246c8ac3fdfcd79d686cf517b2fe55140fc5d1b6408`, intención `0afc0c3fa49346e3364d041e2067606cdeddd6f36b18e45482f09059a56a22eb`, ambos privados 0600, unknown ausente, credenciales temporales retiradas y operador terminado. **No repetir genesis ni delta.**

El rechazo R4 queda superado para esta operación concreta; no se ha establecido su causa. La ejecución usó Gateway y el operador SQL aislado de §8; no acredita aún independencia operativa general de Gateway/DBA. S60 §14 continúa como propuesta normativa. La provisión H1 de nueve LOGIN y seis HMAC, custodia efectiva §11/R6, emisión ROOT, comprobaciones de runtime y puertas materiales V2 del primer despliegue siguen pendientes. No se modificó Fleetia ni se hizo deploy. Preservar el SHA operativo y los recibos originales. [Acta material S63](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7318434919). Este documento de continuidad no sustituye la normativa.

### Cierre de auditoría S63

Se contrastaron las actas de RESTAURANTE, el diff y los logs de CI. La retirada del plan S46 conserva el inventario exacto de PG17 y las comprobaciones GitHub V2. La prueba de `observe` ahora exige que Actions lo rechace con el valor de aprobación de custodio presente. Continúan los adaptadores, árboles SQL, recibos y guardas originales. El [informe único del Draft #100](https://github.com/jdlc86/CartaViva/pull/100) registra el dictamen y la CI del candidato. La decisión mínima pendiente es conservar `ac45fef4` para §11/R6, vínculo §12, ROOT y primer ensayo, y diferir la integración del cambio. Un merge previo exige resolver la continuidad de SHA antes de esas operaciones. [Runbook](../runbooks/SABORA_S58_RELEASE_V2_RUNBOOK.md#s63--procedimiento-sql-normalizado).
