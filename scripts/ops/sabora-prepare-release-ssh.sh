#!/usr/bin/env bash
# Owner-run, one-time release SSH identity preparation. No SSH/VPS or deploy.
set +x
set -euo pipefail
umask 077
die() { printf 'SABORA_SSH_PREP_STOP: %s\n' "$*" >&2; exit 1; }
[[ $# == 5 ]] || die 'usage: prepare-release-ssh.sh OWNER/REPO ISSUE HOST KNOWN_HOSTS_LINE HOST_SHA256_FINGERPRINT'
repo=$1 issue=$2 host=$3 known=$4 pin=$5
env_name=sabora-live
[[ "$repo" =~ ^[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+$ && "$issue" =~ ^[1-9][0-9]*$ && "$host" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || die 'invalid scope'
[[ "$pin" =~ ^SHA256:[A-Za-z0-9+/]{43}$ ]] || die 'invalid approved host fingerprint'
[[ "$known" != *$'\n'* && "$known" != *$'\r'* ]] || die 'one known_hosts line required'
read -r kh_host kh_type kh_key kh_extra <<< "$known"
[[ "$kh_host" == "$host" && "$kh_type" == ssh-ed25519 && "$kh_key" =~ ^[A-Za-z0-9+/]+={0,2}$ && -z "$kh_extra" ]] || die 'exact host Ed25519 pin required'
for tool in gh ssh-keygen base64 mktemp awk grep; do command -v "$tool" >/dev/null || die "missing tool: $tool"; done
owner=$(gh api user --jq .login) || die 'authenticate gh as repository owner, not the Codespaces integration'
[[ "$owner" == "${repo%%/*}" ]] || die 'owner login must match repository owner'
[[ "$(gh api "repos/$repo" --jq .full_name)" == "$repo" ]] || die 'repository mismatch'
[[ "$(gh api "repos/$repo/branches/main" --jq .protected)" == true ]] || die 'main must be protected'
[[ "$(gh api "repos/$repo/issues/$issue" --jq '.state == "open" and (.pull_request == null)')" == true ]] || die 'use an existing open installation issue'
[[ "$(gh api "repos/$repo/environments/$env_name" --jq '.deployment_branch_policy.custom_branch_policies == true and .deployment_branch_policy.protected_branches == false')" == true ]] || die 'sabora-live must use selected branches'
policies=$(gh api --paginate "repos/$repo/environments/$env_name/deployment-branch-policies" --jq '.branch_policies[] | [.name,.type] | @tsv') || die 'cannot inspect branch policy'
[[ "$policies" == $'main\tbranch' ]] || die 'sabora-live must admit only branch main'
names=$(gh api --paginate "repos/$repo/environments/$env_name/secrets" --jq '.secrets[].name') || die 'cannot list environment secrets'
if grep -qxE 'SABORA_SSH_(KEY|KNOWN_HOSTS)_B64' <<< "$names"; then
 die 'release secret already exists; reconcile the previous attempt, never overwrite automatically'
fi
tmp=$(mktemp -d)
trap 'rm -f -- "$tmp/id" "$tmp/id.pub" "$tmp/known_hosts" "$tmp/receipt"; rmdir -- "$tmp"' EXIT
printf '%s %s %s\n' "$kh_host" "$kh_type" "$kh_key" > "$tmp/known_hosts"
[[ "$(ssh-keygen -lf "$tmp/known_hosts" -E sha256 | awk '{print $2}')" == "$pin" ]] || die 'host fingerprint mismatch'
ssh-keygen -q -t ed25519 -N '' -C "sabora-release:$repo" -f "$tmp/id"
client_pin=$(ssh-keygen -lf "$tmp/id.pub" -E sha256 | awk '{print $2}')
[[ "$client_pin" =~ ^SHA256:[A-Za-z0-9+/]{43}$ ]] || die 'client fingerprint invalid'
# Persist the public half before any secret write. A pending receipt is NOT
# permission to install or use it. If interrupted, reconcile from this issue.
{
 printf '### Sabora — preparación SSH de release (pendiente de confirmación)\n\n'
 printf 'Repositorio: %s\n\nEnvironment: %s\n\nHost: %s\n\nPin host: %s\n\nHuella cliente: %s\n\n' "$repo" "$env_name" "$host" "$pin" "$client_pin"
 printf 'Clave pública única (no contiene la privada):\n\n~~~text\n'
 cat "$tmp/id.pub"
 printf '~~~\n\nNo autoriza instalación de la clave ni despliegue. Esperar confirmación del almacenamiento de ambos secretos para esta huella.\n'
} > "$tmp/receipt"
gh issue comment "$issue" --repo "$repo" --body-file "$tmp/receipt"
# Direct stdin; no secret in argv, terminal, issue, git or persistent workspace.
base64 -w0 "$tmp/known_hosts" | gh secret set SABORA_SSH_KNOWN_HOSTS_B64 --env "$env_name" --repo "$repo"
base64 -w0 "$tmp/id" | gh secret set SABORA_SSH_KEY_B64 --env "$env_name" --repo "$repo"
names=$(gh api --paginate "repos/$repo/environments/$env_name/secrets" --jq '.secrets[].name')
grep -qx SABORA_SSH_KEY_B64 <<< "$names" || die 'private key secret not listed'
grep -qx SABORA_SSH_KNOWN_HOSTS_B64 <<< "$names" || die 'host pin secret not listed'
gh issue comment "$issue" --repo "$repo" --body "SABORA_SSH_PREP_COMPLETED: ambos secretos registrados en $env_name; huella cliente $client_pin; pin host $pin. No acredita conexión SSH ni autoriza deploy."
printf 'CONFIGURACION COMPLETADA. Clave pública y huellas registradas en issue #%s. No copiar claves al chat.\n' "$issue"
