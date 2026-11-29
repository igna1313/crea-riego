# Servidor de datos INIA (IP fija)

La API oficial de la Red Agrometeorológica INIA solo acepta conexiones desde la IP registrada
en su formulario de solicitud. Este servidor (Oracle Cloud "Always Free", Ubuntu) guarda la clave
en privado, descarga cada día los datos de todo Chile y los publica en `data/clima/inia/`.
La página web los lee igual que los de CEAZA-Met. La clave nunca llega a GitHub ni al navegador.

| Archivo | Para qué |
|---|---|
| `instalar.sh` | Se ejecuta una vez en el servidor: programas, llave para GitHub, código, tarea diaria. |
| `clave.sh` | Guarda la clave de INIA en `~/.config/crea-riego/inia.env` (permisos 600) y prueba la conexión. |
| `tarea_diaria.sh` | La corre cron cada día a las 09:15 UTC: descarga INIA y publica si hay datos nuevos. |
| `../scripts/actualizar_inia.py` | Conector con la API (`--probar` para diagnosticar). |

Instalación, en la consola del servidor:

```
curl -fsSL https://raw.githubusercontent.com/igna1313/crea-riego/main/servidor/instalar.sh | bash
```

Luego, la línea `ssh-ed25519 …` que muestra el instalador se agrega en GitHub → Settings →
Deploy keys → Add deploy key, con "Allow write access" marcado. Registro: `~/.config/crea-riego/tarea.log`.
