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
- `npm.cmd run build:portable` — Generar el paquete portable para Windows `dist-installer/CoPlanner-Portable-<version>.zip`, `install.ps1` y `SHA256SUMS.txt` (compatible con Smart App Control).
- `npm.cmd run build:installer` — Generar el instalador opcional Inno Setup `dist-installer/CoPlanner-Setup-<version>.exe` (requiere Inno Setup 6).
- `npm.cmd run update:local` — Compilar en modo `--stage-only` y actualizar la instalación local en `C:\Program Files\CoPlanner` sin ejecutar un `.exe` sin firmar (útil con Smart App Control activo durante desarrollo).

---

## Instalador Portable de Windows (Recomendado — compatible con Smart App Control)

CoPlanner se distribuye sin archivos `.exe` sin firmar, utilizando únicamente ejecutables firmados oficialmente (`powershell.exe`, `wscript.exe`, Node.js LTS y el instalador oficial de PostgreSQL).

### Opción A: Instalación o actualización en 1 comando
Abre **PowerShell como Administrador** y ejecuta:

```powershell
irm https://github.com/ivanalexfa/CoPlanner/releases/latest/download/install.ps1 | iex
```

El instalador descarga `CoPlanner-Portable-<version>.zip` desde GitHub Releases, verifica su hash **SHA-256** contra `SHA256SUMS.txt`, abre el asistente gráfico (PostgreSQL, red LAN, Firewall, inicio automático y accesos directos) e inicia el ícono en la bandeja del sistema.

### Opción B: Descarga manual del ZIP
1. Descarga `CoPlanner-Portable-<version>.zip` desde [Releases](https://github.com/ivanalexfa/CoPlanner/releases).
2. Antes de extraerlo, haz clic derecho en el ZIP → **Propiedades** → marca **Desbloquear** → **Aceptar**.
3. Extrae la carpeta y ejecuta **`Install-CoPlanner.cmd`** como Administrador.

> **Desinstalación:** Desde **Configuración → Aplicaciones → CoPlanner** o ejecutando `installer\Uninstall-CoPlanner.ps1`.

### Instalador opcional `.exe` (Inno Setup 6)
Para compilar un `.exe` tradicional (por ejemplo cuando se habilite firma Authenticode):
1. Instala **Inno Setup 6** (`winget install --id JRSoftware.InnoSetup -e`).
2. Ejecuta `npm.cmd run build:installer`.

> **Nota sobre HTTPS:** Para HTTP en red LAN mantén `COOKIE_SECURE=false` en `.env.local`. Si instalas un proxy inverso con HTTPS, cámbialo a `COOKIE_SECURE=true`.

---

## Seguridad, Privacidad y Firma de Código

- **Licencia:** [MIT License](./LICENSE)
- **Privacidad:** [PRIVACY.md](./PRIVACY.md) (100% autohospedado, sin telemetría ni envío de datos a terceros)
- **Seguridad:** [SECURITY.md](./SECURITY.md) (reporte responsable y controles implementados)
- **Política de distribución y firma:** [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md)
