#!/usr/bin/env bash
# Water Budget · guarda la clave de la API de INIA en un archivo privado del servidor
# (nunca se sube a GitHub). Uso:  bash ~/crea-riego/servidor/clave.sh
set -euo pipefail
CONF="$HOME/.config/crea-riego"
mkdir -p "$CONF" && chmod 700 "$CONF"
read -r -s -p "Pega la clave de INIA y presiona Enter (no se verá en pantalla): " CLAVE; echo
CLAVE="$(printf '%s' "$CLAVE" | tr -d '[:space:]')"
[ -n "$CLAVE" ] || { echo "No se ingresó ninguna clave."; exit 1; }
URL="$(grep -s '^INIA_API_URL=' "$CONF/inia.env" | cut -d= -f2- || true)"
umask 077
printf 'INIA_API_KEY=%s\nINIA_API_URL=%s\n' "$CLAVE" "${URL:-https://agromet.inia.cl/api/v4/}" > "$CONF/inia.env"
echo "Clave guardada. Probando la conexión con INIA…"
cd "$(dirname "$0")/.." && set -a && . "$CONF/inia.env" && set +a && python3 scripts/actualizar_inia.py --probar
