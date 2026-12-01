# Sabora V2 — recorrido único de release

**Candidato S58 · [Issue #97](https://github.com/jdlc86/CartaViva/issues/97).** La norma vigente es [V2 §§1–12.1](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md). Esta guía reúne sus pasos y la propuesta S58. Las operaciones materiales requieren sus autorizaciones separadas. Un restaurante, dos PWA y recursos exclusivos Sabora.

## Puertas y dependencias

| Etapa | Mecanismo que se conserva | Riesgo que cubre | Dependencia de Gateway |
|---|---|---|---|
| Solicitud | Issue exacto del propietario o ejecución manual de `sabora-governed-deploy.yml` desde main. Ambos usan el mismo workflow. | Actor ajeno, Issue alterado, SHA obsoleto y autorización reutilizada. | Ninguna. |
| CI y artefacto | Checks de GitHub Actions del SHA exacto y paquete de push a main con manifiesto y SHA256. El controlador verifica contenido y destino. | Trasladar un árbol, imagen o Compose diferente del revisado. | Ninguna. |
| Instalación y mantenimiento | Operador autorizado, fuentes y lanzadores del mismo artefacto verificado, instalación root-owned y revalidación de modo, propietario, ACL, hashes y herramientas. | Controlador sustituido, instalación parcial, pérdida de aislamiento o ampliación de permisos. | Históricamente se usó para preflight y diagnóstico. Una consulta Gateway no acredita el canal de instalación ni la instalación efectiva. |
| DBA estructural | Operador aislado de §8, credencial efímera privada, TLS directo `verify-full`, pin, exclusión DDL, CV005, 23/22 y ledger por COMMIT. | Conexión equivocada, escalada, pérdida de trazabilidad y repetición SQL. | El intento R4 se rechazó antes de crear job. La planificación y el cotejo de ledgers son offline. La independencia operativa DBA sigue pendiente. |
| Provisión H1 | Mismo circuito DBA aprobado, bajo §11 y §12, con stage/Auth históricos protegidos. | Exposición de verificadores y HMAC, rotación accidental y provisión duplicada. | Conveniencia histórica de custodia. La provisión requiere un canal de custodia aceptado y política efectiva de registro acreditada. |
| Envío y resultado | `sabora-live`, clave Sabora, pin de host y comando forzado V2 por SSH. Journal y recibo durable del controlador. | Shell genérica, operación ajena, entrega ambigua y replay. | Ninguna. |
| Postchecks y alerta | Readiness, dos HTTPS y acuse autenticado correlacionado antes de healthy. | Éxito aparente con API, PWA o canal de alerta inoperante. | Ninguna. `sabora-egress` es un componente local de red distinto del producto Gateway. |
| Rollback de aplicación | Mismo workflow/SSH, historial local, versión healthy retenida, aislamiento y recuperación ordinaria aplicable. | Seleccionar una imagen ajena, revertir SQL o reabrir el primer arranque. | Ninguna. En la modalidad del primer arranque ficticio V2 conserva STOP para un segundo release/rollback ordinario. |

Fleetia aporta el patrón de solicitud por SHA, CI y operación separada con comprobación final. Sabora conserva los ámbitos de `sabora-bootstrap` y `sabora-release` y la autorización SQL separada. No se trasladan credenciales, reglas, cuentas, comandos administrativos ni elementos operativos de Fleetia.

## Secuencia de operación

1. **Fijar SHA y estado.** Verificar main protegido, CI del SHA exacto y el paquete de push desde GitHub. Revisar la integridad de las 103 genesis y los 15 delta con `node scripts/ops/sabora-s55-h1-delta.mjs plan <SHA40>` desde el checkout limpio de ese SHA. El resultado solo contiene conteos y digests. La misma verificación se ejecuta en CI sin credenciales.
2. **Resolver los requisitos previos separados.** El DBA admite y ejecuta SQL solo mediante un canal legítimamente acreditado bajo §§8–12.1. El acta S57 registra 103 genesis aplicadas y delta ausente en la última observación. Esa observación es histórica. R4 queda en STOP mientras no conste admisión. El cambio de SHA requiere comprobar la vigencia del expediente y de la autorización específica. Nueve LOGIN y seis firmantes se provisionan en una etapa posterior con custodia §11 acreditada. Los recibos originales de genesis, stage y Auth quedan en su origen. El vínculo privado de §12 conserva su alcance y se valida con el primer recibo delta del SHA final.
3. **Verificar instalación y mantenimiento del controlador por separado.** El instalador autorizado verifica manifiesto y fuente CI, lanzadores, Node, Compose y herramientas aprobadas, padres y rutas root-owned, mounts, TLS, reserva de redes y reglas exclusivas, cuenta/clave restringidas y comprobaciones de aislamiento. La publicación del árbol y su verificación están separadas de un release. El bootstrap histórico transfirió un ZIP inerte con otra procedencia. Su recepción carece de valor como evidencia de instalación V2. Un cambio de controlador requiere un artefacto aprobado y comprobar instalación estable, sin release activo ni journal incierto. Mantener el listener SSH compartido y el requisito de activación `SABORA_RELEASE_AGENT_READY` condicionado a la evidencia material.
4. **Solicitar el primer arranque ficticio.** Con el expediente material real y los permisos vigentes, el propietario abre `[sabora] release deploy <SHA40>` con cuerpo vacío o usa el disparo manual existente en main. El trabajo protegido revalida actor o Issue, main, CI y artefacto, y usa `sabora-live` y la identidad SSH exclusiva. `plan` es opcional, de solo lectura y sin conexión al VPS. El controlador valida los recibos SQL y el ámbito ficticio de un solo uso, los tres servicios y el aislamiento antes de tocar runtime.
5. **Comprobar el resultado en el mismo run.** Revisar el artefacto `sabora-release-result`, correspondiente al resultado healthy del controlador con la operación, SHA y autorización exactos. El controlador lo emite tras readiness, ambos HTTPS, alerta autenticada y registro durable. Ante fallo de transporte o recibo ausente, consultar el journal protegido de esa autorización y el runtime Sabora antes de decidir otra operación. La aceptación del propietario y AP-01..09 se realizan en el calendario aprobado tras el primer ensayo.

### Cotejo offline de un resultado SQL incierto

Conservar los registros de intención, resultado e incertidumbre existentes. De una observación DBA de solo lectura ya autorizada, usar las proyecciones ordenadas de los ledgers `applied_migrations` y `applied_h1_delta`, con nombre, SHA256, versión/ordinal y `application_count`. Representar ausencia de tabla por `null`, solo si la observación acredita esa ausencia. El comando existente del delta admite `reconcile <genesis.json> <delta.json> <directorio-de-intentos>`. Solo lee las proyecciones locales y la presencia de nombres de archivo de intento. No contacta base, lee credenciales ni escribe recibos.

| Resultado | Interpretación |
|---|---|
| `no-delta-observed` | La observación entregada muestra genesis exacto y delta ausente. Requiere admisión material independiente para escribir. |
| `uncertain-stop` | Delta ausente en la observación con intento o resultado registrado. Conciliar antes de cualquier otra acción. |
| `partial-stop` | Existe un ledger incompleto con prefijo exacto. Conservar evidencia y detener; la cadena completa rechaza reejecución. |
| `complete-verify-existing-receipt` | Los 15 registros coinciden. Verificar el recibo protegido existente y su SHA, clúster/TLS, procedencia y catálogo por el circuito vigente. |
| `inconsistent` | Genesis o delta divergen. STOP, conservar y escalar la conciliación. |

## Antes y después

| Medida | Base `8cc3f0b2` | S58 |
|---|---:|---:|
| Solicitudes del propietario por release | 1 | 1 |
| Workflows de ejecución release / controlador instalado admitido | 1 / 1 | 1 / 1 |
| Programas emisores CLI invocados por el workflow | 2 | 1 |
| Puntos de entrada operativos adicionales del código V1 retirados | 4 presentes | 0 de esos 4 |
| Captura manual del JSON de SSH para conservarlo en el run | 1 | 0 |
| Clasificación offline de un ledger delta en el ejecutor existente | 0 | 1 |
| Nuevas firmas, servicios permanentes, expedientes manuales o workflows SQL | 0 | 0 |
| Uso de Gateway por el workflow de release | 0 | 0, con prueba integrada del envío V2 y recibo |

Los cuatro puntos retirados eran la selección V1 del emisor CLI, el CLI separado de rollback, el modo CLI de autorización V1 en el gobernador y la entrada V1 no usada del router instalado. Las bibliotecas que aún usa el laboratorio firmado histórico quedan accesibles desde sus pruebas. Los gates de SHA/CI, cuenta, receptor, estado durable, TLS, aislamiento y evidencia SQL permanecen. La verificación adicional del recibo es automática.

## Matriz del hito y evidencia

| Bloque | Implementación | Evidencia y límite |
|---|---|---|
| A/B · Release V2 | Un emisor para deploy/rollback, pin por archivo sin fallback global, recibo correlacionado publicado por el mismo run. | El laboratorio SSH/Docker V2 usa el emisor, credenciales de laboratorio y receptor de alertas. Comprueba host pin incorrecto, falta de identidad, replay y aislamiento. La instalación y el Environment reales se verifican aparte. |
| C · Delta | Plan exacto y cotejo offline en el ejecutor existente. El modo `apply` queda sujeto a sus guardas. | PG17 NOSUPERUSER ensaya prefijo parcial real, rechazo de replay, rollback, 23/22 y 103+15. No acredita canal DBA real. |
| D · Custodia y aceptación | §11 y §12 preservadas. | R6 y AP-01..09 alojados NOT RUN. |
| E/F · Regresión y operación | CI existente y esta guía. | Los estados de integración y el SHA de los runs están en el PR de S58. La matriz funcional de las dos PWA no cambia de estado por esta entrega. |

**Admisión DBA, provisión, primer despliegue y uso real siguen en NO-GO.** El dictamen de integración se registra en el PR con la evidencia exacta del árbol.
