import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { buildIcoBuffer, ICO_SIZES } from "../../scripts/generate-ico.mjs";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

describe("Generador de icono corporativo (.ico)", () => {
  it("genera una cabecera ICO valida con 5 imagenes PNG multi-resolucion", () => {
    const ico = buildIcoBuffer();

    expect(ico.readUInt16LE(0)).toBe(0); // reserved
    expect(ico.readUInt16LE(2)).toBe(1); // type = icon
    expect(ico.readUInt16LE(4)).toBe(ICO_SIZES.length);
    expect(ICO_SIZES).toEqual([16, 24, 32, 48, 256]);

    for (let i = 0; i < ICO_SIZES.length; i++) {
      const entryOffset = 6 + i * 16;
      const expectedDim = ICO_SIZES[i] >= 256 ? 0 : ICO_SIZES[i];
      expect(ico[entryOffset]).toBe(expectedDim);
      expect(ico[entryOffset + 1]).toBe(expectedDim);
      expect(ico.readUInt16LE(entryOffset + 4)).toBe(1); // planes
      expect(ico.readUInt16LE(entryOffset + 6)).toBe(32); // bpp

      const imgSize = ico.readUInt32LE(entryOffset + 8);
      const imgOffset = ico.readUInt32LE(entryOffset + 12);
      expect(imgSize).toBeGreaterThan(24);
      expect(imgOffset + imgSize).toBeLessThanOrEqual(ico.length);

      const png = ico.subarray(imgOffset, imgOffset + imgSize);
      expect(png.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
      expect(png.readUInt32BE(16)).toBe(ICO_SIZES[i]);
      expect(png.readUInt32BE(20)).toBe(ICO_SIZES[i]);
    }
  });

  it("mantiene el icono SVG y el bitmap 16x16 con margen perimetral transparente (sin sangrado)", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const svg = fs.readFileSync(path.join(root, "src/app/icon.svg"), "utf8");
    expect(svg).toContain('d="M2 6H18V10H6V22H18V26H2Z"');
    expect(svg).toContain('d="M16 12H30V26H16ZM20 16V22H26V16Z"');

    const ico = buildIcoBuffer([16]);
    const imgSize = ico.readUInt32LE(6 + 8);
    const imgOffset = ico.readUInt32LE(6 + 12);
    const png = ico.subarray(imgOffset, imgOffset + imgSize);

    // Extraer chunk IDAT del PNG 16x16 RGBA
    let pos = 8;
    const idatParts: Buffer[] = [];
    while (pos < png.length) {
      const length = png.readUInt32BE(pos);
      const type = png.subarray(pos + 4, pos + 8).toString("ascii");
      if (type === "IDAT") {
        idatParts.push(png.subarray(pos + 8, pos + 8 + length));
      }
      pos += 12 + length;
      if (type === "IEND") break;
    }

    const raw = zlib.inflateSync(Buffer.concat(idatParts));
    const stride = 1 + 16 * 4;
    expect(raw.length).toBe(16 * stride);

    const alphaAt = (x: number, y: number) => raw[y * stride + 1 + x * 4 + 3];

    for (let i = 0; i < 16; i++) {
      expect(alphaAt(0, i), `left edge (0,${i})`).toBe(0);
      expect(alphaAt(15, i), `right edge (15,${i})`).toBe(0);
      expect(alphaAt(i, 0), `top edge (${i},0)`).toBe(0);
      expect(alphaAt(i, 15), `bottom edge (${i},15)`).toBe(0);
    }

    expect(alphaAt(2, 4), "interior C").toBe(255);
    expect(alphaAt(9, 7), "interior o").toBe(255);
  });
});

describe("Scripts PowerShell del instalador", () => {
  const psFiles = [
    "installer/runtime/autostart.ps1",
    "installer/runtime/stop-coplanner.ps1",
    "installer/runtime/tray.ps1",
    "installer/provision.ps1",
    "installer/uninstall-cleanup.ps1",
    "installer/install.ps1",
    "installer/Uninstall-CoPlanner.ps1",
  ];

  it("existen y parsean sin errores de sintaxis en PowerShell", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    for (const rel of psFiles) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full), `Falta ${rel}`).toBe(true);
    }

    if (process.platform !== "win32") return;

    const quotedPaths = psFiles.map((rel) => `'${path.join(root, rel).replace(/'/g, "''")}'`).join(",");
    const cmd = `$failed = $false; foreach ($p in @(${quotedPaths})) { $errs = $null; [System.Management.Automation.Language.Parser]::ParseFile($p, [ref]$null, [ref]$errs) | Out-Null; if ($errs.Count -gt 0) { $failed = $true; Write-Output "FILE: $p"; $errs | ForEach-Object { Write-Output $_.ToString() } } }; if ($failed) { exit 1 }`;
    const res = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", cmd],
      { encoding: "utf8" }
    );
    expect(res.status, `Error de sintaxis en scripts PowerShell:\n${res.stdout}\n${res.stderr}`).toBe(0);
  }, 20_000);

  it("CoPlanner.iss incluye validacion, ejecucion controlada de provision.ps1, marcador .provisioned y DbPasswordFile", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const issPath = path.join(root, "installer/CoPlanner.iss");
    const iss = fs.readFileSync(issPath, "utf8");

    expect(iss).toContain("NextButtonClick");
    expect(iss).toContain("CurStepChanged");
    expect(iss).toContain(".provisioned");
    expect(iss).toContain("DbPasswordFile");
    expect(iss).toContain("CanLaunchAfterInstall");
  });

  it("prioriza la IP LAN como URL predeterminada en lan-server, .bat y bandeja", () => {
    const root = path.resolve(import.meta.dirname, "../..");

    const lanServer = fs.readFileSync(path.join(root, "scripts/lan-server.mjs"), "utf8");
    expect(lanServer).toContain("const mainUrl = lanUrl || localUrl;");

    const bat = fs.readFileSync(path.join(root, "Iniciar CoPlanner.bat"), "utf8");
    expect(bat).toContain("getPrimaryLanIPv4");
    expect(bat).toContain('set "URL=http://%LAN_IP%"');
    expect(bat).not.toContain('set "URL=http://%MDNS_HOST%"');

    const tray = fs.readFileSync(path.join(root, "installer/runtime/tray.ps1"), "utf8");
    expect(tray).toMatch(/function Get-AppUrl[\s\S]*?\$st\.lanUrl/);
    expect(tray).toMatch(/\$itemCopy\.Add_Click[\s\S]*?\$st\.lanUrl/);
  });

  it("build-installer empaqueta dependencias externas completas de exceljs y pg y verifica el runtime", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const buildScript = fs.readFileSync(path.join(root, "scripts/build-installer.mjs"), "utf8");

    expect(buildScript).toContain("ensureExternalServerPackages");
    expect(buildScript).toContain('"exceljs"');
    expect(buildScript).toContain('"pg"');
    expect(buildScript).toContain("verifyStagedRuntime");
    expect(buildScript).toContain("--stage-only");
  });

  it("incluye instalador portable, políticas actualizadas, licencia MIT, workflows y metadatos PE en CoPlanner.iss", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    for (const rel of [
      "LICENSE",
      "PRIVACY.md",
      "SECURITY.md",
      "CODE_SIGNING_POLICY.md",
      ".github/workflows/ci.yml",
      ".github/workflows/release.yml",
      "scripts/update-installed.mjs",
      "installer/install.ps1",
      "installer/Install-CoPlanner.cmd",
      "installer/Uninstall-CoPlanner.ps1",
    ]) {
      expect(fs.existsSync(path.join(root, rel)), `Falta ${rel}`).toBe(true);
    }

    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    expect(pkg.scripts["build:portable"]).toBe("node scripts/build-installer.mjs --portable");

    const buildScript = fs.readFileSync(path.join(root, "scripts/build-installer.mjs"), "utf8");
    expect(buildScript).toContain("--portable");
    expect(buildScript).toContain("buildPortablePackage");
    expect(buildScript).toContain("SHA256SUMS.txt");

    const policy = fs.readFileSync(path.join(root, "CODE_SIGNING_POLICY.md"), "utf8");
    expect(policy).not.toContain(
      "Free code signing provided by SignPath.io, certificate by SignPath Foundation."
    );
    expect(policy).toContain("CoPlanner-Portable-");

    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    expect(readme).not.toContain(
      "Free code signing provided by SignPath.io, certificate by SignPath Foundation."
    );
    expect(readme).toContain("CoPlanner-Portable-");

    const iss = fs.readFileSync(path.join(root, "installer/CoPlanner.iss"), "utf8");
    expect(iss).toContain("LicenseFile=..\\LICENSE");
    expect(iss).toContain("VersionInfoVersion=");
    expect(iss).toContain("VersionInfoProductName=CoPlanner");
    expect(iss).toContain("VersionInfoDescription=");
  });
});
