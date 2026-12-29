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
   - Aplica cualquier migración pendiente, compila solo si hubo cambios y levanta el servidor en `0.0.0.0:3000` junto con el puerto **`80`** (directo cuando está libre) y anuncio mDNS opcional `http://coplanner.local`.
   - De forma predeterminada **abre el navegador en la IP LAN del equipo** (ejemplo: `http://192.168.1.10`).
   - Muestra en consola `Enlace principal` (`http://<IP-LAN>`) y el `Alias mDNS` opcional (`http://coplanner.local`).
   - Entra a **`http://<IP-LAN>/setup`** la primera vez para crear tu cuenta de Administrador.

---

## Permitir Acceso desde la Red LAN (Firewall de Windows)

En la PC servidor, abre **PowerShell como Administrador** y ejecuta:

```powershell
New-NetFirewallRule -DisplayName "CoPlanner LAN HTTP" -Direction Inbound -Protocol TCP -LocalPort 80,3000 -Action Allow
New-NetFirewallRule -DisplayName "CoPlanner LAN mDNS" -Direction Inbound -Protocol UDP -LocalPort 5353 -Action Allow
```

Los demás usuarios de la oficina/red pueden entrar usando la **IP LAN** que muestra `Iniciar CoPlanner.bat` o la bandeja del sistema (y opcionalmente `http://coplanner.local` si la red permite mDNS).

> **Nota sobre redes corporativas:** Si tu red bloquea multicast mDNS (UDP `5353`), el acceso por IP LAN funciona siempre sin configuración adicional.

---

## Comandos Útiles

- `npm.cmd run setup` — Reejecutar el asistente de configuración de `.env.local` y base de datos.
- `npm.cmd run db:migrate` — Crear la base (si no existe) y aplicar migraciones SQL pendientes.
- `npm.cmd run build` — Compilar versión optimizada.
- `npm.cmd run start:lan` — Levantar servidor de producción (IP LAN principal en puerto `80` + alias mDNS opcional).
- `Iniciar CoPlanner.bat dev` — Levantar en modo desarrollo con Turbopack y apertura en la IP LAN.
- `npm.cmd run build:installer` — Generar el instalador Windows `dist-installer/CoPlanner-Setup-<version>.exe` (requiere Inno Setup 6).
- `npm.cmd run update:local` — Compilar en modo `--stage-only` y actualizar la instalación local en `C:\Program Files\CoPlanner` sin ejecutar un `.exe` sin firmar (útil con Smart App Control activo durante desarrollo).

---

## Instalador Windows (`.exe`) con Bandeja del Sistema

Para desplegar CoPlanner en un equipo nuevo sin necesidad de abrir CMD:

1. Instala **Inno Setup 6** en tu equipo de compilación (`winget install --id JRSoftware.InnoSetup -e`).
2. Ejecuta `npm.cmd run build:installer`.
3. Distribuye `dist-installer/CoPlanner-Setup-<version>.exe`.

El instalador empaqueta la compilación `standalone` de Next.js, instala **Node.js LTS** y **PostgreSQL** con `winget` si faltan, aplica migraciones, configura reglas de **Firewall** (`80`, puerto HTTP y mDNS UDP `5353`), registra el **inicio automático** y ejecuta el servidor oculto con su ícono junto al reloj de Windows (menú con abrir, copiar enlace LAN, reiniciar, ver registro, inicio automático y salir).

> **Nota sobre HTTPS:** Para HTTP en red LAN mantén `COOKIE_SECURE=false` en `.env.local`. Si instalas un proxy inverso con HTTPS, cámbialo a `COOKIE_SECURE=true`.

---

## Seguridad, Privacidad y Firma de Código

- **Licencia:** [MIT License](./LICENSE)
- **Privacidad:** [PRIVACY.md](./PRIVACY.md) (100% autohospedado, sin telemetría ni envío de datos a terceros)
- **Seguridad:** [SECURITY.md](./SECURITY.md) (reporte responsable y controles implementados)
- **Política de firma de código:** [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md)

> Free code signing provided by SignPath.io, certificate by SignPath Foundation.
