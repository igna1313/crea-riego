#!/usr/bin/env bash
# Water Budget · instalador del servidor de datos (Ubuntu en Oracle Cloud "Always Free")
#
# Se ejecuta UNA vez en el servidor con:
#   curl -fsSL https://raw.githubusercontent.com/igna1313/crea-riego/main/servidor/instalar.sh | bash
#
# Qué hace:
#   1. Instala git, python3 y actualizaciones de seguridad automáticas.
#   2. Crea una llave propia del servidor para publicar datos en GitHub (solo este repositorio).
#   3. Descarga el código de la plataforma.
#   4. Prepara un archivo privado para la clave de INIA (solo lo lee este usuario).
#   5. Programa la descarga diaria de datos.
# No abre puertos ni instala servidores web: el servidor solo sale a buscar datos.
set -euo pipefail

REPO_HTTPS="https://github.com/igna1313/crea-riego.git"
DIR="$HOME/crea-riego"
CONF="$HOME/.config/crea-riego"
LLAVE="$HOME/.ssh/crea_riego_github"

echo "== 1/5 Instalando programas (1-3 minutos)…"
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git python3 curl ca-certificates cron unattended-upgrades >/dev/null
sudo systemctl enable --now cron >/dev/null 2>&1 || true

echo "== 2/5 Llave para publicar en GitHub…"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
[ -f "$LLAVE" ] || ssh-keygen -q -t ed25519 -N "" -C "crea-riego-servidor" -f "$LLAVE"
# Huellas oficiales de GitHub, obtenidas por HTTPS desde su API (evita aceptar una llave falsa)
curl -fsS https://api.github.com/meta | python3 -c 'import json,sys; [print("github.com", k) for k in json.load(sys.stdin)["ssh_keys"]]' > "$HOME/.ssh/known_hosts_github" \
  || ssh-keyscan -t ed25519,rsa github.com > "$HOME/.ssh/known_hosts_github" 2>/dev/null
if ! grep -q "Host github-crea" "$HOME/.ssh/config" 2>/dev/null; then
  printf 'Host github-crea\n  HostName github.com\n  User git\n  IdentityFile %s\n  IdentitiesOnly yes\n  UserKnownHostsFile %s\n' "$LLAVE" "$HOME/.ssh/known_hosts_github" >> "$HOME/.ssh/config"
fi
chmod 600 "$HOME/.ssh/config"

echo "== 3/5 Descargando la plataforma…"
if [ -d "$DIR/.git" ]; then git -C "$DIR" pull -q --ff-only; else git clone -q "$REPO_HTTPS" "$DIR"; fi
git -C "$DIR" remote set-url --push origin "git@github-crea:igna1313/crea-riego.git"
git -C "$DIR" config user.name "crea-riego-servidor"
git -C "$DIR" config user.email "crea-riego-servidor@users.noreply.github.com"

echo "== 4/5 Archivo privado para la clave de INIA…"
mkdir -p "$CONF" && chmod 700 "$CONF"
[ -f "$CONF/inia.env" ] || printf 'INIA_API_KEY=\nINIA_API_URL=https://agromet.inia.cl/api/v4/\n' > "$CONF/inia.env"
chmod 600 "$CONF/inia.env"

echo "== 5/5 Programando la descarga diaria (06:15 hora de Chile aprox.)…"
( crontab -l 2>/dev/null | grep -v "servidor/tarea_diaria.sh" || true
  echo "15 9 * * * bash $DIR/servidor/tarea_diaria.sh >> $CONF/tarea.log 2>&1" ) | crontab -

IP=$(curl -fsS https://api.ipify.org 2>/dev/null || echo "no se pudo leer")
INIA=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 https://agromet.inia.cl/api/v4/ 2>/dev/null || echo "sin respuesta")

echo
echo "================  LISTO  ================"
echo "IP pública de este servidor:  $IP"
echo "Respuesta de INIA:            $INIA   (403 = aún no autorizan esta IP; es normal antes de la clave)"
echo
echo "Copia la línea de abajo (empieza con ssh-ed25519) y pégala en GitHub:"
echo "  github.com/igna1313/crea-riego → Settings → Deploy keys → Add deploy key"
echo "  Título: servidor oracle   ·   marca 'Allow write access'"
echo
cat "$LLAVE.pub"
echo
echo "Cuando INIA te entregue la clave, guárdala con:"
echo "  bash ~/crea-riego/servidor/clave.sh"
echo "========================================="
