# CartaViva / Sabora — continuidad de la sesión 58
**Fecha:** 02-12-2026. **Sesión de conversación 58; hito técnico S64.** Documento de continuidad, no normativo. Repositorio exclusivo `jdlc86/CartaViva`. Un restaurante, dos PWA. No tocar Fleetia ni recursos ajenos. El contrato normativo y sus decisiones expresas prevalecen sobre este documento. No concede autorización de SQL, VPS, merge o deploy.

## 1. Fuentes y punto de partida

- [Continuidad sesión 56, hasta S63](SESSION_56_HANDOFF_2026-11-30.md). No se localizó un handoff independiente de sesión 57; reconstrucción del avance posterior mediante las actas GitHub de S64, no mediante suposiciones.
- [Contrato V2 y decisión temporal de Gateway §16](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md), [runbook único](../runbooks/SABORA_S58_RELEASE_V2_RUNBOOK.md), [tablero vivo](../tracking/SABORA_LIVE_PROJECT_TRACKER.md).
- [Issue operativo #97](https://github.com/jdlc86/CartaViva/issues/97), [Draft #100](https://github.com/jdlc86/CartaViva/pull/100).
- Main material `ac45fef46e076d8627e73407425fd3d225c53bf1`, 5/5 CI acreditados. El candidato auditado `8e35cbb9e9035fa7a859718d1c6f94fc38967fa8` tuvo 6/6 controles aplicables y 13/13 pruebas focalizadas, CV005+B2 y aceptación visual final SKIPPED. El HEAD previo a este handoff `620bfba5c656789bbd4e352f08cd040433d243e7` incluye cambios posteriores de preparación SSH y documentación; no extrapolar los PASS del candidato anterior.
- Mantener #100 Draft y main operativo hasta completar los consumidores del recibo delta o aprobar y probar expresamente su continuidad al SHA destino. No fusionar por actualizar documentación ni cambiar el SHA de los recibos.

## 2. Decisiones del propietario y reglas de trabajo

- Se suspende temporalmente la exigencia de independencia de Gateway. Se permite utilizar Gateway para apoyar operaciones de Sabora, sin rediseñar el sistema solo para retirarlo. §16 documenta la decisión de esta sesión; la integración normativa en main queda diferida. No implica cambiar la arquitectura de release V2 ni autorización indiscriminada.
- Se conserva el objetivo separado de eliminar dependencia administrativa DBA; no confundirlo con eliminar la autoridad técnica necesaria de PostgreSQL, ni introducir un DBA humano adicional.
- Prioridad: cerrar el primer despliegue ficticio y permitir al propietario validar visual y funcionalmente ambas PWA. Evitar nuevos PR, refactorizaciones, duplicidad de herramientas y repetir preparaciones ya verificadas.
- Despliegues VPS requieren autorización expresa y aislamiento completo. Usar solo recursos propios Sabora; nunca credenciales, contenedores, redes o servicios Fleetia. Mantener separación entre implementación, pruebas desechables y validación real.
- Auth alojado AP-01..09 y aceptación humana se mantienen después del primer arranque ficticio conforme al calendario aprobado, sin atribuirles PASS por aplazamiento. Sin explotación real hasta los requisitos ordinarios.

## 3. Estado acreditado (últimas actas, no nueva inspección)

| Ámbito | Estado y evidencia |
|---|---|
| Supabase RESTAURANTE | **PASS material 118/118** (103 genesis + 15 delta), 89/89 tablas RLS habilitada y forzada, sin aplicaciones inválidas. [Cierre S63](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7318434919). No repetir SQL ni reetiquetar recibo. |
| Recibos | Delta SHA256 `09de4cc8d3f83171f80e6246c8ac3fdfcd79d686cf517b2fe55140fc5d1b6408`, original preservado; copia idéntica en evidencias release. |
| Vínculo §12 | Candidato formado, cotejado y **aprobado por propietario** el 02-12, digest `aaf80866b98a92c35a34403eec4f8b5d9e2a349cb3d68a56f05973665dc2aaec`, ligado al SHA operativo y al sujeto Auth histórico. Pendiente comprobar stage/secretos íntegros al provisionar. [Aprobación](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7336878579). |
| Custodia §11/R6 | STOP provisión: perfil alojado csvlog/default y parámetros incompatibles con guardia R5, entrega temporal rechazada por controles OpenAI antes de ID. No atribuir el rechazo a Supabase ni eludirlo. R6 observación directa y prueba sintética alojada NOT RUN. [Acta](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7328328544). |
| H1/ROOT | 9 LOGIN y 6 HMAC de provisión pendientes; emisión ROOT pendiente. Última lectura: sujeto Auth preparado, sin staff/titulares/grants ROOT. No fingir recibos ni ejecutar provisión mientras §11 STOP. |
| Controlador V2, código | **PASS material del componente**: 32/32 archivos y ambos ELF cotejados con artefacto original CI exacto; Node privado, Compose, CA y recibos presentes. Se reutilizaron bytes históricos idénticos, no árboles antiguos. [Acta](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7328883661). No repetir descarga/instalación. No equivale a instalación integral. |
| TLS/ingress | Certificado/clave y CA locales PASS para sabora.allaiso.com y gestion-sabora.allaiso.com. Ingress cotejado con 15 rangos Cloudflare; tránsito HTTPS, Full(strict), reserva y aislamiento final no acreditados. [Acta](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7328631441). |
| SSH GitHub | Propietario ejecutó script; recuperación 403 de Codespaces y alta de `SABORA_SSH_KEY_B64` y `SABORA_SSH_KNOWN_HOSTS_B64` en sabora-live, registro automático de pública y pin. [Confirmación](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7340554176). Los secretos bootstrap previos son distintos; no reutilizar ni rotar por defecto. |
| SSH/sudo local | **PASS material local**: incompatibilidad sudo-rs resuelta quitando solo !requiretty de regla Sabora; prueba de entorno, comandos/argumentos denegados, acceso sin TTY y regla literal NOSETENV. Cuenta sabora-release locked y clave única restrict/comando fijo instalada. [Acta final](https://github.com/jdlc86/CartaViva/issues/97#issuecomment-7340826294). Sin cambiar sshd/sudo global. El ensayo anterior con -E fue fallo parcial, no PASS. |
| SSH desde Actions | **NOT RUN**: no hay acreditación end-to-end con privada del Environment. La invocación local llegó al controlador y rechazó instalación incompleta por ausencia de installation.json. No habilitar readiness. |
| Configuración material V2 | Pendientes instalación integral y verificación de controller/runtime/activation/allocation, mounts, egress guard, aislamiento/reserva y manifiesto final; cotejar estado actual antes de crear nada. |
| Receptor durable | Worker no existe según declaración del propietario. Código existente en `deploy/sabora-alert-receiver/`; pendiente publicación en cuenta Cloudflare del propietario, configuración exclusiva y ACK real. No se dispone de acceso Cloudflare acreditado en el último corte. |
| Primer despliegue ficticio | **NO-GO operativo**. No deploy realizado; no aceptación visual/funcional real de PWA. |

## 4. Instalación repetible para otros restaurantes

El propietario exige conservar el procedimiento completo para montar desde cero otro restaurante con otra cuenta, repo, dominio, proyecto Supabase y credenciales independientes. Se guardaron [guía de instalación general](../runbooks/SABORA_NEW_RESTAURANT_INSTALLATION.md), [preparación SSH](../runbooks/SABORA_RELEASE_SSH_PREPARATION.md) y [script parametrizado](../../scripts/ops/sabora-prepare-release-ssh.sh) en #100. Incluyen Codespaces, solución 403, pin independiente, generación y registro de pública sin copiar al chat, secretos del Environment, conciliación de fallos y compatibilidad sudo-rs. El recorrido SSH de generación está acreditado; la instalación completa de un restaurante no. Los workflows y contratos todavía tienen referencias específicas que deben adaptarse y probarse en una instalación nueva. No reutilizar claves, recibos ni autorizaciones de esta instalación.

## 5. Siguiente bloque de ejecución

1. Cotejar estado GitHub, Environment sabora-live restringido a main y configuración SSH ya instalada. Acreditar conexión real desde Actions con comando restringido mediante mecanismo autorizado, sin activar deploy ni readiness; distinguir rechazo esperado por falta de manifiesto de un error de transporte. No introducir workflow permanente adicional sin defecto demostrado.
2. En paralelo lógico, resolver custodia §11/R6 por una vía legítima y compatible con el proveedor, sin desactivar logging ni rebajar guardas. Gateway puede utilizarse dentro de su alcance autorizado. No repetir entregas rechazadas ni inventar resultados. Solo tras PASS, ejecutar provisión 9 LOGIN/6 HMAC y ROOT con el vínculo aprobado §12 y autorizaciones correspondientes.
3. Completar material V2 restante, egress/ingress/aislamiento y receptor durable existente de Cloudflare, con sus evidencias. No redescargar controlador, regenerar claves ni repetir delta.
4. Verificar manifiesto final, readiness y autorización específica de deploy del SHA operativo. Ejecutar el primer despliegue gobernado únicamente cuando se cumplan las puertas; comprobar API y HTTPS de ambas PWA. El propietario realizará la aceptación visual/funcional y AP-01..09 según calendario.
5. Tras el hito actualizar normativa, tablero y guía de instalación con evidencias, y resolver integración #100 sin romper continuidad de recibos.

Artefactos CI del SHA material: controlador 15510641055 y paquete 15509626915; según acta caducan el 08-12-2026 a las 16:07:33 y 16:08:05 UTC respectivamente. Verificar disponibilidad antes de necesitarlos; no asumir que seguirán accesibles. No modificar main, ni repetir aplicación SQL, ni emitir autorizaciones por este handoff.

## 6. Cierre documental de sesión 58

Se crea este handoff y se registra la decisión §16 en la misma rama del Draft #100. No se ejecutan pruebas, SQL, VPS, publicación Cloudflare ni deploy como parte de esta actualización; no hay nuevo PR ni merge. No se declara resuelto §11 ni instalación V2 integral. Las actas enlazadas son la evidencia histórica; revalidar condiciones vivas antes de operaciones nuevas.


## 7. S64 — cotejo vivo del VPS y conciliación de puertas (02-12-2026)

Gateway autorizado como herramienta de apoyo por §16. Diagnósticos de solo lectura Sabora-only, sin SQL, deploy ni cambios VPS:
- `job_01M8V2KB7D00VRCFDK2AHPJF2P` SUCCESS: cuenta exclusiva UID/GID 22020 sin grupos suplementarios, home y shell correctos, clave pública única con huella coincidente con acta S64, sudoers propio parser PASS, Node/Compose/CA y código presentes.
- `job_01M8V2KY750029K1NNY0GHK411` SUCCESS: inventario de código y referencias de rutas del controlador.
- `job_01M8V2MF4K004B2JDEBB0CGRWH` SUCCESS: hashes del manifiesto CI instalado, ELF, regla sudoers y recibo delta coinciden exactamente con S64/S63. Directorios privados de estado, bundles, staging y autorizaciones presentes. Ausentes en sus **rutas efectivas**: `/etc/sabora/release/controller.json`, `/etc/sabora/release/runtime.env`, `/etc/sabora/release/installation.json`, `/var/lib/sabora-release/controller/allocation.json`, `/etc/sabora/runtime/activation.json` y `/etc/sabora/runtime/egress-policy.json`. Directorio de secretos presente, sin inspeccionar sus contenidos ni valores. No inferir custodia por su existencia. La plantilla versionada deploy/sabora-release-controller.json es V1; no instalarla como configuración V2: el esquema real lo valida scripts/ops/sabora-release-installation-v2.mjs.
- SSH Actions: el [workflow del SHA material](https://github.com/jdlc86/CartaViva/blob/ac45fef46e076d8627e73407425fd3d225c53bf1/.github/workflows/sabora-governed-deploy.yml) limita plan a GitHub/CI; execute solo admite deploy/rollback, Environment sabora-live y readiness explícito. No hay modo de sonda SSH separado en ese workflow. No usar deploy/rollback como prueba, modificar main, ampliar ramas del Environment ni copiar la privada. NOT RUN; resolver una prueba admisible o su secuencia mediante decisión expresa, conservando controles.
- Cloudflare: búsqueda de plugin no devolvió un conector pertinente. Consulta de metadatos de sesiones de navegador Gateway bloqueada antes de devolver datos: action_required, titular debe aceptar nuevas condiciones en https://trygateway.sh/app/legal/accept. No se inició navegador ni se accedió a Cloudflare. El Worker existente en Git del SHA operativo tiene Durable Object SABORA_RECEIPTS y exige RECEIVER_HOST y SABORA_SOURCE_IPV4 reales. No publicar con valores inventados. Pendiente acceso autorizado a la cuenta del propietario.

**Dictamen:** componentes ya instalados conservados y cotejados, no repetir. Instalación integral y SSH desde Actions NOT RUN/incompletos, §11/R6 y provisión ROOT pendientes, primer deploy NO-GO. No nueva autorización operativa ni modificación de main, Supabase, Cloudflare, Fleetia o configuración global. Próximo avance material: acceso Cloudflare y preparación de receptor/egress; custodia §11 continúa como puerta independiente. Mantener el SHA y los recibos originales.
