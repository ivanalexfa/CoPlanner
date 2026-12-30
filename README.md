# CoPlanner

Workspace colaborativo **100% local / LAN** para gestión de proyectos, entregables diarios, bitácora auditada y documentación tipo Notion sobre **PostgreSQL 15+** — sin servicios externos, sin suscripciones y sin telemetría.

## Capacidades principales

- **Proyectos y Tablero Kanban:** gestión de fases, plataformas, estados e importancia con tablero Kanban drag-and-drop y ciclo automático (las nuevas tareas inician en *En progreso* y pasan a *Completada* al entregar todos sus entregables como cumplidos).
- **Bitácora diaria (`Mi Día`):** registro diario de tareas, entregables y bitácoras extra con enlaces, archivos de evidencia y asociación directa a proyectos.
- **Calendario corporativo y Excel (`.xlsx`):** vista mensual y semanal por colaborador con exportación estructurada a Excel de múltiples hojas.
- **Páginas y bases de datos tipo Notion:** editor por bloques con menú de comandos `/`, subpáginas anidadas y bases de datos inline con 5 vistas (*Tabla, Kanban, Lista, Calendario y Galería*).
- **Tiempo real y seguridad local:** actualizaciones por Server-Sent Events (`/api/events`), autenticación local `scrypt` con sesiones `httpOnly` en PostgreSQL y archivos servidos con validación de permisos.

---

## Instalación en Windows 10/11 (Recomendada — Instalador Portable)

A partir de **`v0.3.0`**, CoPlanner se distribuye como **paquete portable sin archivos `.exe` sin firmar**, compatible con **Windows 11 Smart App Control**. Durante la instalación y ejecución solo intervienen ejecutables firmados oficialmente (`powershell.exe`, `wscript.exe`, Node.js LTS y el instalador oficial de PostgreSQL).

### Opción A: Instalación o actualización en 1 comando (recomendada)

Abre **PowerShell como Administrador** y ejecuta:

```powershell
irm https://github.com/ivanalexfa/CoPlanner/releases/latest/download/install.ps1 | iex
```

El instalador:
1. Descarga `CoPlanner-Portable-<version>.zip` desde GitHub Releases y **verifica su hash SHA-256** contra `SHA256SUMS.txt`.
2. Abre un asistente gráfico para elegir carpeta, PostgreSQL (instalar automáticamente o usar uno existente), puerto, alias mDNS, Firewall e inicio automático.
3. Conserva tu `.env.local`, base de datos y archivos cuando detecta una instalación previa.
4. Crea accesos directos, registra la desinstalación en Windows y arranca el ícono en la bandeja del sistema (sin dejar una ventana CMD abierta).

### Opción B: Descarga manual del ZIP

1. Descarga `CoPlanner-Portable-<version>.zip` desde [Releases](https://github.com/ivanalexfa/CoPlanner/releases).
2. Antes de extraerlo, haz clic derecho en el ZIP → **Propiedades** → marca **Desbloquear** → **Aceptar**.
3. Extrae la carpeta y ejecuta **`Install-CoPlanner.cmd`** como Administrador.

> **Desinstalación:** Desde **Configuración → Aplicaciones → CoPlanner** o ejecutando `installer\Uninstall-CoPlanner.ps1` dentro de la carpeta instalada.

---

## Despliegue manual / Desarrollo local

### Requisitos en la PC Servidor
1. **Node.js 20 LTS o superior** (`node -v`).
2. **PostgreSQL 15 o superior** corriendo como servicio (`localhost:5432`).

### Pasos rápidos
1. Copia o clona la carpeta `CoPlanner` en la PC servidor.
2. Ejecuta **`Configurar CoPlanner.bat`** para ingresar las credenciales de PostgreSQL, generar `.env.local` con un `SESSION_SECRET` aleatorio, crear la base y correr las migraciones de `db/migrations/`.
3. Ejecuta **`Iniciar CoPlanner.bat`** para compilar (solo si hubo cambios) y levantar el servidor en `0.0.0.0:3000` junto con el puerto **`80`** y anuncio mDNS opcional `http://coplanner.local`.
4. De forma predeterminada se abre la **IP LAN** del equipo (ej. `http://192.168.1.10`). Entra a `http://<IP-LAN>/setup` la primera vez para crear tu cuenta de Administrador.

### Permitir acceso desde la red LAN (Firewall de Windows)

En PowerShell como Administrador:

```powershell
New-NetFirewallRule -DisplayName "CoPlanner LAN HTTP" -Direction Inbound -Protocol TCP -LocalPort 80,3000 -Action Allow
New-NetFirewallRule -DisplayName "CoPlanner LAN mDNS" -Direction Inbound -Protocol UDP -LocalPort 5353 -Action Allow
```

> **Nota sobre redes corporativas:** Si tu red bloquea multicast mDNS (UDP `5353`), el acceso por IP LAN funciona siempre sin configuración adicional.
>
> **Nota sobre HTTPS:** Para HTTP en red LAN mantén `COOKIE_SECURE=false` en `.env.local`. Si colocas un proxy inverso con HTTPS, cámbialo a `COOKIE_SECURE=true`.

### Comandos útiles

- `npm.cmd run setup` — Reejecutar el asistente de configuración de `.env.local` y base de datos.
- `npm.cmd run db:migrate` — Crear la base (si no existe) y aplicar migraciones SQL pendientes.
- `npm.cmd run build` — Compilar versión optimizada de Next.js.
- `npm.cmd run start:lan` — Levantar servidor de producción (IP LAN principal en puerto `80` + alias mDNS opcional).
- `Iniciar CoPlanner.bat dev` — Levantar en modo desarrollo con Turbopack.
- `npm.cmd run build:portable` — Generar `dist-installer/CoPlanner-Portable-<version>.zip`, `install.ps1` y `SHA256SUMS.txt`.
- `npm.cmd run build:installer` — Generar el instalador opcional Inno Setup `dist-installer/CoPlanner-Setup-<version>.exe` (requiere Inno Setup 6).
- `npm.cmd run update:local` — Compilar en modo `--stage-only` y actualizar una instalación local en `C:\Program Files\CoPlanner`.

---

## Seguridad, Privacidad y Distribución

- **Licencia:** [MIT License](./LICENSE)
- **Privacidad:** [PRIVACY.md](./PRIVACY.md) — 100% autohospedado, sin telemetría ni envío de datos a terceros.
- **Seguridad:** [SECURITY.md](./SECURITY.md) — reporte responsable, arquitectura defensiva y controles implementados.
- **Política de distribución y firma:** [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md) — verificación SHA-256 y preparación para firma Authenticode futura.
