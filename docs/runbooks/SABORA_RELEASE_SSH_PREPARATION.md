# Preparación reutilizable de identidad SSH de release — V2

Este es un recurso de preparación del propietario, no un instalador del VPS, no un workflow de release y no una autorización de deploy. Sustituye la copia manual de la clave pública por el patrón S48 de registro en GitHub. El [contrato normativo V2](../architecture/SABORA_SIMPLIFIED_DEPLOYMENT_V2.md) conserva prioridad.

## Una vez por instalación (un restaurante)

1. Preparar el repositorio de ese restaurante y su cuenta de propietario, rama main protegida, Environment sabora-live limitado exclusivamente a la rama main y un Issue abierto de instalación. El VPS, proyecto Supabase, dominios y credenciales deben pertenecer a esa instalación. No reutilizar claves privadas, secretos, recibos ni identidades de otro restaurante.
2. Obtener por canal independiente autenticado (por ejemplo consola del proveedor) la clave pública Ed25519 del servidor y su fingerprint SHA256. No confiar solo en ssh-keyscan ni en un pin de otro VPS. La línea known_hosts tiene exactamente el host del workflow, ssh-ed25519 y la clave pública. Si cambia el host, contrastar también el contrato de release.
3. Desde Codespaces o una terminal Linux de confianza, autenticar gh como propietario, con permisos para consultar configuración de rama/Environment y administrar sus secretos. Si el token de integración de Codespaces no tiene acceso, usar la autenticación normal de propietario de gh, sin copiar tokens en Issues ni chats.
4. Ejecutar el script versionado:

```bash
bash scripts/ops/sabora-prepare-release-ssh.sh OWNER/REPO ISSUE HOST 'HOST ssh-ed25519 CLAVE_PUBLICA_HOST' 'SHA256:HUELLA_HOST'
```

El script comprueba propietario, repo, main protegido, Issue, Environment limitado a main y pin exacto. Si encuentra cualquiera de los dos secretos de release existentes, se detiene: no rota, sobrescribe ni borra automáticamente. Genera una nueva Ed25519 con archivos temporales privados fuera del checkout, registra únicamente la pública y huellas en el Issue como pendiente, guarda SABORA_SSH_KNOWN_HOSTS_B64 y SABORA_SSH_KEY_B64 por stdin en el Environment, comprueba los nombres y publica confirmación. Retira los temporales al salir. No cambia configuración de GitHub, no inicia SSH, no concede privilegios ni activa readiness.

5. El operador de instalación verifica autor del Issue, coincidencia de huellas, confirmación y procedencia, y solo entonces configura la pública en la identidad exclusiva sabora-release con restrict y command fijo, según V2. Verificar pin, acceso y negativas sin tocar SSH compartido. Un receipt pendiente o parcial exige conciliación, no reintento automático. Si se produjo un alta parcial, revisar el estado real de ambos secretos y la clave pública registrada; cualquier retirada o rotación es decisión separada del propietario. No pedir la privada al operador.

## Alcance de reutilización

Este procedimiento admite otro owner/repo/host/pin sin editar el script. No convierte aún el producto completo en una plantilla de despliegue universal: los scopes de repo, propietario, IP, dominios, proveedor y proyecto Supabase que hoy están fijados en los contratos y workflow requieren su propia parametrización, revisión y pruebas para una nueva instalación. Cada restaurante conserva su entorno y sus secretos nuevos. El primer despliegue de Sabora sigue usando el SHA operativo certificado hasta finalizar sus puertas materiales. No fusionar este recurso para cambiar dicho SHA antes de tiempo.

Para el restaurante actual, conservar las actas de S48 (Issue #84, pin comprobado por el propietario) y S64 (Issue #97). Los secretos de bootstrap anteriores no son los de release y se mantienen hasta una retirada autorizada. El script no sustituye las comprobaciones de aislamiento, SQL, ROOT, alerta, manifiesto final ni aceptación.
