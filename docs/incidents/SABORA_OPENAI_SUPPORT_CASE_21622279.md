# Expediente de incidencia y seguimiento — OpenAI Support #21622279

**Proyecto:** CartaViva / Sabora · **Repositorio:** jdlc86/CartaViva  
**Corte documental:** 22-12-2026 (Europe/Madrid) · **Estado:** ABIERTO, causa no determinada, remisión técnica no verificada.  
**Responsable de seguimiento:** propietario del proyecto; próxima sesión que reciba una comunicación de soporte.  
**Naturaleza:** documento de continuidad e incidencia, NO normativa de producto, NO autorización de ejecución. La normativa y los recibos de GitHub prevalecen para las decisiones técnicas.  
**Tablero operativo:** [Issue #97 / hoja viva](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7377363666).  
**SHA operativo comprobado al elaborar este expediente:** `71a38548a8cb5e67e9a23984c519cc4405e50910`. No se modifica main.

## 1. Resumen para la siguiente sesión

Se investigan cuatro sucesos relacionados, pero no equivalentes: (A) rechazo de ejecución SQL SSH del 30-11; (B) rechazo de entrega de una credencial temporal del 01-12; (C) negativas posteriores del asistente a invocar la operación o sondas; (D) publicación Cloudflare Worker rechazada por el conector el 02-12. Las operaciones se referían a infraestructura propia, con autorización de propietario y procedimientos de custodia. Esto no demuestra admisión de una llamada específica por la plataforma.

La investigación de OpenAI no ha determinado la causa, no ha confirmado falsos positivos ni la compatibilidad de las acciones concretas. En C07 y en el original en inglés incorporado en C08, soporte dice que encontró el anuncio de escalado del 09-12, pero no pudo verificar que el equipo especializado lo recibiera ni emitiera conclusiones. Recomienda usar flujos administrativos propios autorizados y ya existentes, independientes de las integraciones bloqueadas, previa comprobación directa de que los cambios no estén aplicados. **Es una orientación para la administración independiente del propietario, no un desbloqueo, una excepción de seguridad ni una reparación de las integraciones.**

La incidencia de soporte permanece abierta; la operación de H1 continúa sin resultado material acreditado en las actas disponibles. Las migraciones estructurales 118/118 y la publicación del Worker ya se completaron en sus respectivos procedimientos autorizados. No confundir la investigación de los fallos históricos con trabajo operativo todavía pendiente. No repetirlos.

## 2. Origen y cronología técnica comprobada

Todas las horas se expresan en UTC y, cuando consta, Madrid (CET, UTC+1 en diciembre). No asignar una hora exacta a una acción sin registro.

| Fecha / sesión | Incidente o resultado | Evidencia y límite |
|---|---|---|
| 30-11-2026, S55-34 | Dos entregas previas de entradas privadas de proveedores por `write_secret_file` de Gateway, correctamente recibidas y comprobadas sin divulgar valores. | [Acta S55-34](https://github.com/jdlc86/CartaViva/pull/92#issuecomment-7276223551); no prueba identidad de las llamadas posteriores. |
| 30-11-2026, S55-36 (A) | Preflight PostgreSQL directo con contraseña efímera consumida, TLS verify-full, PASS. Segunda entrega realizada; la llamada posterior de ejecución de delta fue reportada como rechazada antes de obtener ID. Limpieza comprobada; delta y H1 no ejecutados en ese intento. | [Acta S55-36](https://github.com/jdlc86/CartaViva/pull/92#issuecomment-7276663705). El rechazo fue de la ejecución posterior, no de esa segunda entrega. |
| 01-12-2026, S63, 16:51:32–16:53:09 UTC | Preflight y aplicación de 15 SQL delta exitosa por el procedimiento existente. PostgreSQL 17, TLS directo verificado, credencial efímera y limpieza. | Jobs `job_01M8S89HMB00E044G4FAHEMAZM` y `job_01M8S8C4RE00PB1X059E0PWPZZ`. [Acta S63](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7318434919). 103 genesis + 15 delta, 89 RLS. No aprovisionó las 9 cuentas LOGIN / 6 HMAC. |
| 01-12-2026, S64, 22:45:22–22:45:28 UTC | Preflight anterior falló por CA: `COMMAND_EXIT_NONZERO` / `approved_ca_missing`. | `job_01M8SWHDNB000CKAH0PE6MGYC5`. Error local distinto del rechazo de entrega. |
| 01-12-2026, S64, 22:45:46–22:45:49 UTC | Normalización de PEM correcta, marcador password_absent. | `job_01M8SWJ56W00W3VQ6ESBGD5DC5`. |
| 01-12-2026, S64 (B), **22:45:49–22:46:19 UTC / 23:45:49–23:46:19 CET** | Solicitud de entrega temporal de contraseña para preflight H1 reportada como rechazada antes de obtener ID. | [Acta S64](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7328328544). Intervalo inferido entre trabajos adyacentes, no timestamp exacto del rechazo. Herramienta invocada, texto literal y código no recuperados. No hay trabajo visible de entrega, ni confirmación de llegada a Gateway. |
| 01-12-2026, S64, 22:46:19–22:46:22 UTC | Limpieza correcta, operador terminado. | `job_01M8SWK5QB00DNKTY3WV8FBE84`. No hubo preflight directo H1 posterior ni provisión. |
| 02-12-2026, S64 (D) | Cloudflare conectado, lecturas correctas; publicación PUT del Worker reportada como bloqueada antes de respuesta HTTP; ausencia del nombre exacto constatada después de ese intento. | [Acta del bloqueo Cloudflare](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7344224907). No atribuir el rechazo a un error HTTP del proveedor. |
| 02-12-2026, S64, 17:26:16 UTC | Publicación del Worker por procedimiento administrativo documentado y validación del receptor desde host. | [Acta de publicación](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7342563232). ACK 200, duplicado 409, origen ajeno 403, inválido/caducado 400, GET 404. La incidencia del conector sigue abierta, el Worker ya existe según acta. |
| 03-12-2026, S69–S71 | Continuidad H1 custodiada, perfil R6 observado compatible con excepción ficticia S68; controlador V2 exacto actualizado. Provisión no ejecutada. | [S69](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7390346615), [S71](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7390984541). |
| 03-12-2026, S72 | Diagnóstico forense y auditoría comparativa del receptor. | [Informe S72](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7392179244), [auditoría de código](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7392673929). Causa no determinable; siete funciones equivalentes en S55/S63/actual, no prueba de igualdad de solicitudes al conector. |
| 03–04-12-2026 y posteriores (C) | ChatGPT no invocó nuevamente la transferencia, ni las sondas dirigidas al rechazo; explicó que su negativa se basaba en el antecedente y no en un error nuevo de Gateway. | Conversaciones facilitadas a soporte por el propietario; no nuevos IDs de entrega. Distinguir negativa del asistente de un rechazo efectivo de herramienta. |
| 16-12-2026, corte documental | main sigue en SHA 71a38548, comprobado por lectura de GitHub. | No se han ejecutado nuevas comprobaciones de infraestructura para elaborar este expediente. No presentar el estado histórico de runtime como una observación actual. |

Comprobación independiente en S72: conexión ChatGPT → Gateway → VPS y comandos de solo lectura funcionaron. El job `job_01M8YVSQSX00KE5976K69XVQJY` terminó con error ordinario 127 por Node fuera del PATH general, no rechazo de seguridad; `job_01M8YVTFCW00DS0E44E87G4JRF` completó cotejo del ejecutor, UID/GID y presencia de Node privado. Esto no prueba la admisión de una transferencia de secretos. Parte de los registros históricos S55 ya no se recuperaban.

## 3. Histórico de comunicaciones de soporte y del propietario

**Proveniencia:** correos y respuestas de soporte aportados por el propietario en las conversaciones de CartaViva. No se ha consultado un buzón ni se dispone de una exportación completa con cabeceras. C08 conserva excepcionalmente el original en inglés aportado el 22-12 por el propietario. Se conserva el contenido sustantivo en español, los extractos literales decisivos y los mensajes enviados cuya existencia se acredita por los hilos pegados. Las respuestas AI anteriores se identifican como tales. Se omiten enlaces de seguimiento de correo, datos privados de conversación, duplicados ingleses y credenciales. Las fechas sin cabecera se indican como fecha de comunicación al proyecto o intervalo, no como fecha exacta de emisión. Los borradores del asistente no constituyen prueba de envío.

### C01 · 03–04 de diciembre: intercambios con soporte asistido por IA

El propietario pregunta por un procedimiento autorizado de transferencia sin exposición de secretos. Soporte AI distingue sandboxes OpenAI-hosted (Vaults, variables de entorno y hosts admitidos) de entornos self-hosted (gestor/proxy de secretos propio). Solicita producto, error exacto y paso. Posteriormente indica que no existe un log descargable con la causa exacta de cada bloqueo; pide literal/captura redactada, fecha y zona, modelo/superficie y nombre del conector; recomienda feedback mediante pulgar abajo. Señala que permisos de la app no anulan protecciones y que no existe un procedimiento general de excepción individual. El propietario comunica «Permitir todo» en Gateway.

En otro mensaje AI dice que un rechazo previo no implica necesariamente bloqueo indefinido y recomienda un reintento para capturar el error. El asistente no lo ejecutó. No interpretar esa orientación genérica como autorización de una acción concreta, ni como confirmación de falso positivo. La orientación posterior de soporte humano expresa que no se necesita repetir las operaciones.

### C02 · 04-12-2026, 00:24 CET (cabecera citada): petición de conversación original

Soporte AI: «Por favor, envíe la URL original de la conversación de ChatGPT o el ID de conversación que contenga el intento bloqueado de transferencia de credenciales de Gateway. Esto identificará la acción específica para su revisión antes de que le aconsejemos una forma compatible de completar el aprovisionamiento».

Respuesta enviada por el propietario (reproducida en un correo posterior): comunica el intervalo 01-12 22:45:49–22:46:19 UTC, S64, solicita investigar rechazo y restricciones posteriores, aporta un enlace de conversación y el número de caso. El enlace se conserva en el hilo privado de soporte; se comprobó después que era posterior al incidente original.

### C03 · 04-12-2026 (comunicado al proyecto): Idelle, OpenAI Support

Soporte indica que la conversación proporcionada se creó el 02-12 a las 09:25 UTC, después del incidente del 01-12. Solicita:
- confirmar si el rechazo se produjo en otra conversación o si el timestamp correspondía a otro intento;
- enlace original o captura redactada, si existe;
- si la restricción actual fue separada, nombre de integración de Gateway tal como aparece en ChatGPT y hora aproximada con zona.

Mantiene abiertas las cuestiones de Cloudflare y migración. No incluir credenciales, tokens ni información sensible.

El propietario aclaró que el rechazo original y las negativas posteriores eran incidentes separados; el enlace suministrado era relevante para las negativas posteriores. Se facilitó la referencia S64 y los timestamps. **No se ha recuperado la URL original.** El título de conversación «56» fue sugerido como candidato no confirmado; no atribuirle el incidente sin cotejo. El enlace de la conversación posterior no sirve para identificar el evento del 01-12.

### C04 · 05-12-2026, 17:54 CET (cabecera citada; comunicado al proyecto el 06-12): Idelle

«Evaluaré el rechazo original utilizando las marcas de tiempo y la referencia del repositorio proporcionadas, y revisaré los rechazos posteriores por separado usando los enlaces de conversación que compartió».

Explica que Permitir todas las acciones en Cloudflare no anula los controles de seguridad ni garantiza compatibilidad. Solicita URL/captura/grabación existente de Gateway, solo si se localiza. Indica: «No es necesario repetir la operación, cambiar los permisos ni volver a enviar la información proporcionada anteriormente». Mantiene abiertas las tres cuestiones y dice que la evidencia todavía no establece causa ni método compatible.

**Respuesta enviada por el propietario**, citada en el correo siguiente:
> Hola, Idelle: Muchas gracias por la aclaración y por continuar con la investigación de las incidencias reportadas. Quedo a la espera de los resultados de la revisión técnica y de una solución que me permita continuar con el desarrollo y despliegue de mi aplicación, actualmente condicionado por estas restricciones. Agradezco vuestra atención y quedo a vuestra disposición si necesitáis información adicional. Un saludo, Juan.

### C05 · 09-12-2026 (comunicado al proyecto): Idelle, anuncio de escalado

«Según la investigación realizada hasta ahora, los registros disponibles no han establecido la causa del rechazo original de Gateway ni de las negativas posteriores de ChatGPT. Tampoco hemos confirmado si la implementación de Cloudflare Worker y la operación de aprovisionamiento de Gateway solicitada son compatibles a través de sus respectivas integraciones».

«Remitiré su caso para una revisión técnica especializada, incluidos los sellos de tiempo del incidente, las referencias de la conversación, las restricciones de implementación de Cloudflare y las preocupaciones relacionadas con la migración de la base de datos».

Reitera no repetir operaciones, no cambiar permisos y no reenviar información. Pide enlace original solo si se recupera. Caso abierto, sin resolución confirmada ni flujo alternativo compatible disponible.

**Importante:** anuncio de remisión, no confirmación de recepción por equipo especializado.

### C06 · 16-12-2026 (comunicado al proyecto): Idelle, aclaración general

«El bloqueo de seguridad que encontraste no indica necesariamente una infracción de las Políticas de uso de OpenAI. Ciertas operaciones pueden requerir comprobaciones de seguridad adicionales o pueden estar restringidas en función de las capacidades de la integración».

Aclara que éxito de lectura de Cloudflare no establece compatibilidad de publicación y que las salvaguardas de Gateway/SQL no garantizan admisión. Recomienda revisión de planes/configuración no sensible y análisis de resultados, sin solicitar operaciones restringidas. Remite a ayuda de plugins/apps y comprobaciones adicionales de seguridad. Dice que causa y flujo compatible siguen sin confirmarse; reconoce solicitud de priorización; no repetir llamadas ni reenviar evidencias.

El propietario recibió un borrador de seguimiento solicitando conclusiones de la revisión especializada, distinción entre comportamiento esperado/falso positivo, capacidades reales y solución compatible. No consta envío literal de ese borrador.

### C07 · Última respuesta aportada al corte del 16-12-2026 (fecha de emisión no incluida): OpenAI Support

Transcripción sustantiva facilitada por el propietario (se omite únicamente el enlace de seguimiento de correo):

> Hola,
>
> He revisado el caso #21622279 y he encontrado el mensaje del 9 de diciembre en el que se indicaba que lo remitiríamos para una revisión especializada, pero no pude verificar que el equipo lo recibiera ni que emitiera conclusiones. Revisé por separado la migración SSH de Gateway del 30 de noviembre, el rechazo de aprovisionamiento de Gateway del 1 de diciembre, las denegaciones posteriores de ChatGPT y el despliegue de Cloudflare del 2 de diciembre. Informaste de que la migración devolvió no job ID y de que el Worker no estaba presente aunque las llamadas de solo lectura de Cloudflare funcionaban. Esas observaciones no establecen por qué se detuvieron las acciones. No pude verificar que las integraciones afectadas admitan las acciones específicas de aprovisionamiento, migración o despliegue, ni determinar si los bloqueos eran esperados o falsos positivos. El equipo de soporte todavía necesita verificar la remisión y si los registros de esos intentos pueden distinguir una acción no admitida de un bloqueo de seguridad aplicado por error.
>
> Para continuar ejecutando el trabajo sin depender de las integraciones bloqueadas, utiliza tu flujo de trabajo autorizado de despliegue de Cloudflare Workers para el Worker y tu flujo de trabajo existente de administración de servidores o bases de datos para el aprovisionamiento y la migración de PostgreSQL revisada. Antes de ejecutar un cambio, verifica directamente en el destino que aún no se haya aplicado, y conserva las credenciales en tu propio sistema aprobado de gestión de secretos. Esta es una ruta de ejecución separada, no una solución para las integraciones. No necesitas repetir las llamadas bloqueadas, cambiar los permisos de la aplicación ni volver a enviar pruebas. Para saber cómo verificar el resultado de una acción, consulta [Solución de problemas de plugins y apps en ChatGPT; enlace de seguimiento omitido].
>
> Saludos,
> OpenAI Support

**Interpretación limitada:** soporte no acredita la recepción del escalado ni su conclusión; no declara falsos positivos; no resuelve los conectores ni certifica que las llamadas originales estén admitidas. La recomendación de ejecución separada se refiere al flujo propio del propietario, legítimamente autorizado. No encomienda a ChatGPT repetir una acción rechazada con otro agente, herramienta, canal, variante o credencial. No prescribe un mecanismo nuevo para H1. El estado operativo ya materializado (S63 y publicación del Worker) se debe distinguir de las observaciones históricas que menciona soporte.

**Último borrador de respuesta preparado para el propietario (envío no acreditado):** agradece la orientación independiente, solicita confirmación efectiva de la remisión técnica, investigación de posibles falsos positivos, capacidades/limitaciones de integraciones y resolución; mantiene caso abierto. No reenviar pruebas por rutina.

### C08 · 22-12-2026 (incorporación al expediente; fecha de emisión no incluida): OpenAI Support, texto original en inglés

El propietario comunica una nueva actualización y aporta el siguiente texto en inglés (sin cabeceras ni identificador de correo). Coincide sustantivamente con la traducción ya registrada en C07; no es posible establecer si es un nuevo envío independiente o el original de la comunicación anterior.

> I checked case #21622279 and found the December 9 message saying we would refer it for specialist review, but I couldn’t verify that the team received it or issued findings. I reviewed the November 30 Gateway SSH migration, the December 1 Gateway provisioning rejection, the later ChatGPT refusals, and the December 2 Cloudflare deployment separately. You reported that the migration returned no job ID and that the Worker was absent even though Cloudflare read-only calls worked. Those observations don’t establish why the actions stopped. I couldn’t verify that the affected integrations support the specific provisioning, migration, or deployment actions, or determine whether the blocks were expected or false positives. Support still needs to verify the referral and whether the records from those attempts can distinguish an unsupported action from a safety block applied in error.
>
> To continue executing the work without relying on the blocked integrations, use your authorized Cloudflare Workers deployment workflow for the Worker and your existing server or database administration workflow for provisioning and the reviewed PostgreSQL migration. Before running a change, verify directly in the destination that it hasn’t already been applied, and keep credentials in your own approved secret-management system. This is a separate execution path, not a fix for the integrations. You don’t need to repeat the blocked calls, change app permissions, or resend evidence. For how to verify an action’s outcome, see Troubleshooting plugins and apps in ChatGPT.
>
> Best, OpenAI Support

**Novedad material:** ninguna frente a C07. Se conserva el original en inglés como referencia textual. La última comunicación aportada reitera que soporte debe verificar la remisión y que no puede determinar compatibilidad ni causa de los bloqueos; no certifica el estado actual de las integraciones. Estados A–F sin cambios. No atribuir al mensaje una autorización específica, una resolución o una confirmación de revisión especializada.

**Seguimiento recomendado (no enviado):** pedir en el mismo hilo que se confirme la recepción efectiva de la remisión del 9 de diciembre, el estado de la investigación y, cuando estén disponibles, conclusiones separadas para cada incidente y las acciones admitidas por cada integración. Aclarar que el flujo administrativo independiente no resuelve la incidencia de los conectores. No repetir llamadas ni reenviar evidencias ya aportadas.

## 4. Estado y cuestiones pendientes

| ID | Cuestión a resolver por soporte | Estado al corte / criterio de cierre |
|---|---|---|
| A | Ejecución SQL SSH 30-11 sin job ID | Abierta como incidencia de integración; el delta concreto ya se aplicó S63. Cierre del incidente requiere respuesta específica sobre causa o limitación y orientación verificable. |
| B | Entrega efímera H1 01-12 | Abierta; no se sabe si la llamada llegó a Gateway. Causa, compatibilidad y mecanismo de integración no acreditados. |
| C | Negativas posteriores del asistente | Abierta; separarlas del rechazo original y no presentar una negativa previa a la invocación como nueva respuesta de Gateway. |
| D | Publicación Worker 02-12 | Abierta como incidencia del conector; publicación material ya acreditada. No redeploy para diagnosticar. |
| E | Remisión técnica anunciada 09-12 | No verificada. Solicitar confirmación de recepción y estado/conclusiones del equipo. No afirmar que hay revisión activa confirmada. |
| F | URL original o literal del rechazo B | No recuperados. Aportar únicamente si se localiza evidencia existente, saneada y por canal privado. No es requisito para repetir la operación. |

No consta infracción determinada de políticas, prohibición permanente, autorización especial, levantamiento de controles ni diagnóstico causal. La respuesta más reciente no prueba que una restricción siga activa o haya desaparecido en tiempo real.

## 5. Continuidad del proyecto, independiente del ticket

La fuente operativa sigue siendo la [normativa V2](https://github.com/jdlc86/CartaViva/blob/71a38548a8cb5e67e9a23984c519cc4405e50910/docs/architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md), el [runbook único](https://github.com/jdlc86/CartaViva/blob/71a38548a8cb5e67e9a23984c519cc4405e50910/docs/runbooks/SABORA_S58_RELEASE_V2_RUNBOOK.md), y la hoja viva #97. Consultarlos antes de actuar.

- S63: 118 SQL estructurales aplicados; no repetir, reinicializar ni modificar recibos.
- Worker: publicación acreditada; no confundir con integración Cloudflare bloqueada. Revalidación de estado solo cuando proceda según normativa.
- S71: controlador V2 exacto actualizado; provisión H1 9 LOGIN/6 HMAC y preflight directo NOT RUN; instalación final/readiness/deploy/ROOT pendientes según última acta. No certificarlos por la comunicación de soporte.
- El propietario puede continuar por sus propios flujos administrativos autorizados, respetando la recomendación de soporte y la normativa. Verificar directamente el destino antes de cualquier cambio; secretos en custodia aprobada, nunca en chat, correo o GitHub. No rediseñar ni ampliar privilegios sin justificación y aprobación. Ninguna instrucción de soporte constituye autorización del propietario para despliegue, ni levanta las restricciones del asistente.
- Antes de retomar el trabajo, contrastar vigencia del stage/recibos (S71 cita 24-12-2026 UTC), disponibilidad de originales CI (S70 cita caducidad 10-12), SHA, estado directo y autorizaciones de la ventana real. No dar por disponibles artefactos históricos ni inventar expiraciones nuevas. No repetir CI o migraciones por rutina; resolver únicamente carencias materiales acreditadas.
- Cualquier operación se limita a Sabora. Fleetia y recursos compartidos ajenos fuera de alcance. No tocar Docker, red, SSH o configuración global. Despliegue al VPS requiere autorización expresa e aislamiento completo. Evitar complejidad adicional, dependencias de DBA o de Gateway para release; aplicar las decisiones normativas vigentes, incluida la suspensión temporal §16 en su alcance, sin reinterpretarlas.

## 6. Protocolo de seguimiento en futuras sesiones

1. Abrir **este documento en su rama de seguimiento** (enlace desde Issue #97) y leer la última entrada, no reconstruir el caso desde memoria.
2. Cuando el propietario aporte una nueva respuesta, registrar fecha de emisión si consta, fecha de recepción en el proyecto, remitente, contenido sustantivo fiel o transcripción saneada, qué solicita soporte y qué novedades se acreditan. Identificar con claridad borradores y mensajes enviados. Mantener el histórico acumulativo: no sobrescribir ni borrar entradas anteriores.
3. Actualizar los estados A–F y el resumen del corte; distinguir confirmación, intención de escalado, diagnóstico, recomendación y cierre. Si no hay cambio material, consignarlo. No inferir una autorización o una prohibición permanente.
4. Si soporte solicita el enlace original, revisar únicamente fuentes ya existentes accesibles al propietario. No inventar URLs, ni repetir llamadas bloqueadas para producir un error; no buscar canales de evasión. No remitir credenciales, tokens, enlaces de seguimiento de correo, datos de sesión o logs sin sanear. El enlace original de chat solo por soporte privado.
5. Responder en el mismo hilo de caso #21622279. No abrir otro ticket ni volver a aportar pruebas por rutina. Pedir de forma concreta confirmación de remisión, estado del especialista, conclusiones por incidencia y operaciones admitidas, si todavía faltan.
6. Actualizar este único archivo en la rama documental con un commit de seguimiento; mantener su enlace estable desde #97. No alterar main congelado ni crear un PR por cada correo. Cuando haya resolución material, registrar fecha, alcance exacto, evidencia y límites. No confundir cierre de soporte con validación del despliegue.
7. Si la siguiente sesión tiene como objetivo retomar H1 o desplegar, leer normativa y hoja viva; no usar este expediente como autorización ni como runbook operativo. No repetir pruebas de desarrollo para diagnosticar un rechazo externo sin nueva evidencia.

### Plantilla para una nueva entrada de correo

- ID: C09 (continuar numeración).
- Fecha del correo / zona: [si consta; de lo contrario, no consta].
- Fecha de incorporación al expediente:
- Remitente / destinatario: [soporte AI, soporte humano, propietario; sin datos privados innecesarios].
- Tipo: recibido / enviado confirmado / borrador no enviado.
- Texto saneado:
- Novedad acreditada:
- Preguntas o acciones solicitadas:
- Estado A–F y siguiente actuación:
- Referencias adicionales: [solo evidencias permitidas, sin secretos].

## 7. Referencias estables

- [Issue #97 y hoja viva](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7377363666).
- [Rechazo original S55-36](https://github.com/jdlc86/CartaViva/pull/92#issuecomment-7276663705).
- [S63 éxito material](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7318434919).
- [S64 entrega rechazada](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7328328544).
- [Cloudflare rechazo del conector](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7344224907) y [publicación material](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7342563232).
- [S71 límite de instalación](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7390984541).
- [S72 diagnóstico](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7392179244) y [auditoría](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7392673929).
- [Soporte OpenAI](https://help.openai.com/) · caso #21622279, responder en hilo existente.
- [Permisos de apps](https://help.openai.com/en/articles/20001495-managing-app-permissions-in-chatgpt) · referencia pública ya citada en la investigación, no diagnóstico específico.

**Registro de edición:** v1, 16-12-2026. Expediente elaborado a petición del propietario a partir de actas de GitHub y comunicaciones aportadas. No se verificó el buzón original ni se incluyeron cabeceras completas. No se realizaron operaciones de infraestructura, nuevas transferencias, SQL ni despliegues.

**Registro de edición:** v2, 22-12-2026. Incorporado C08 (texto original inglés aportado por el propietario); coincide sustantivamente con C07. No se conoce fecha de emisión ni se puede verificar si fue un nuevo envío. No cambia el diagnóstico ni el estado de A–F. Actualización exclusivamente documental, sin comprobaciones nuevas de infraestructura ni operaciones de despliegue.
