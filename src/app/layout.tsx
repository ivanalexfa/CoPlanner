import type { Metadata } from "next";
import SplashScreen from "@/components/brand/SplashScreen";
import "./globals.css";

export const metadata: Metadata = {
  title: "CoPlanner · Workspace de Proyectos y Bitácora",
  description:
    "Plataforma colaborativa de gestión de proyectos, entregables diarios, bitácora auditada y workspace tipo Notion.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("coplanner.theme");if(t==="dark"){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}if(!sessionStorage.getItem("coplanner.splash")&&!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)){document.documentElement.dataset.splash="pending";}}catch(e){}})();`,
          }}
        />
        <link href="https://fonts.googleapis.com" rel="preconnect" />
        <link crossOrigin="" href="https://fonts.gstatic.com" rel="preconnect" />
        <link
          href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400&family=Space+Grotesk:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen antialiased selection:bg-[#0F5C4D] selection:text-white bg-[#FAFBF9] dark:bg-[#0E1715] text-neutral-800 dark:text-neutral-100">
        <SplashScreen />
        {children}
      </body>
    </html>
  );
}
