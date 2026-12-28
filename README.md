# CoPlanner — Guía de Despliegue Local / Servidor LAN (PostgreSQL)

CoPlanner funciona **100% en local** sobre **PostgreSQL** (sin servicios externos ni Supabase):
- **Base de datos**: PostgreSQL 15+ (probado con PostgreSQL 18).
- **Autenticación**: cuentas locales con hash `scrypt` + sesiones persistentes en DB (`httpOnly`).
- **Archivos y evidencias**: guardados en `./storage/` y servidos con validación de permisos.
- **Tiempo real**: Server-Sent Events (`/api/events`).

---

## Requisitos en la PC Servidor

1. **Node.js 20 LTS o superior** (`node -v`).
2. **PostgreSQL 15 o superior** instalado y corriendo como servicio (`localhost:5432`).

---

## Instalación en 3 Pasos

1. Copia la carpeta `CoPlanner` a la PC que servirá como host en la LAN.
2. Haz doble clic en **`Configurar CoPlanner.bat`**:
   - Ingresa host (`localhost`), puerto (`5432`), usuario (`postgres`), tu contraseña de PostgreSQL y el nombre de la base (`coplanner`).
   - El asistente genera `.env.local` con un `SESSION_SECRET` aleatorio, **crea la base de datos automáticamente** y ejecuta las migraciones de `db/migrations/`.
3. Haz doble clic en **`Iniciar CoPlanner.bat`**:
   - Aplica cualquier migración pendiente, compila solo si hubo cambios y levanta el servidor en `0.0.0.0:3000` junto con un reenvío al **puerto `80`** y anuncio mDNS **`http://coplanner.local`**.
   - Muestra en consola las URLs `Enlace principal` (`http://coplanner.local`) y `IP LAN respaldo` (ejemplo: `http://192.168.1.31`).
   - Entra a **`http://coplanner.local/setup`** la primera vez para crear tu cuenta de Administrador.

---

## Permitir Acceso desde la Red LAN (Firewall de Windows)

En la PC servidor, abre **PowerShell como Administrador** y ejecuta:

```powershell
New-NetFirewallRule -DisplayName "CoPlanner LAN HTTP" -Direction Inbound -Protocol TCP -LocalPort 80,3000 -Action Allow
New-NetFirewallRule -DisplayName "CoPlanner LAN mDNS" -Direction Inbound -Protocol UDP -LocalPort 5353 -Action Allow
```

Los demás usuarios de la oficina/red podrán entrar usando **`http://coplanner.local`** (o la IP de respaldo que muestra `Iniciar CoPlanner.bat`).

> **Nota sobre redes corporativas:** Si tu red bloquea multicast mDNS (UDP `5353`), los dispositivos siempre pueden acceder por la IP LAN mostrada en consola (o añadiendo `<IP-DEL-HOST> coplanner.local` en el archivo `hosts` del equipo).

---

## Comandos Útiles

- `npm.cmd run setup` — Reejecutar el asistente de configuración de `.env.local` y base de datos.
- `npm.cmd run db:migrate` — Crear la base (si no existe) y aplicar migraciones SQL pendientes.
- `npm.cmd run build` — Compilar versión optimizada.
- `npm.cmd run start:lan` — Levantar servidor de producción con `http://coplanner.local` (puerto `80` + mDNS).
- `Iniciar CoPlanner.bat dev` — Levantar en modo desarrollo con Turbopack y `http://coplanner.local`.

> **Nota sobre HTTPS:** Para HTTP en red LAN mantén `COOKIE_SECURE=false` en `.env.local`. Si instalas un proxy inverso con HTTPS, cámbialo a `COOKIE_SECURE=true`.
