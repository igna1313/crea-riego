#!/usr/bin/env bash
# Water Budget · tarea diaria del servidor: descarga la red nacional INIA y la publica en la página.
# La programa instalar.sh con cron. Registro en ~/.config/crea-riego/tarea.log
set -uo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
CONF="$HOME/.config/crea-riego"
cd "$DIR" || exit 1
echo "---- $(date -u '+%F %T UTC')"

# Traer la última versión (el servidor no guarda cambios propios fuera de data/clima/inia)
git fetch -q origin main && git reset -q --hard origin/main || { echo "no se pudo actualizar el código"; exit 1; }

set -a; . "$CONF/inia.env"; set +a
if [ -z "${INIA_API_KEY:-}" ]; then echo "Sin clave INIA todavía: nada que hacer."; exit 0; fi

python3 scripts/actualizar_inia.py || { echo "falló la descarga INIA"; exit 1; }

git add data/clima/inia
if git diff --cached --quiet; then echo "Sin datos nuevos."; exit 0; fi
git commit -q -m "Clima INIA: datos al $(date -u +%F)"
for i in 1 2 3; do
  if git push -q origin HEAD:main; then echo "Publicado."; exit 0; fi
  sleep 20; git pull -q --rebase origin main || true
done
echo "No se pudo publicar en GitHub (¿falta la Deploy key con permiso de escritura?)"; exit 1
