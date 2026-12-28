"use client";

import React from "react";

interface CoPlannerLogoProps {
  collapsed?: boolean;
  height?: number;
  className?: string;
}

/**
 * Logotipo escalable de CoPlanner: dos trazos geométricos puros (C + o)
 * que se leen nítidos desde favicon 16×16 y forman directamente las letras "Co"
 * integradas con el namemark "Planner".
 */
export default function CoPlannerLogo({
  collapsed = false,
  height = 28,
  className = "",
}: CoPlannerLogoProps) {
  const monogram = (
    <g>
      {/* Trazo 1: "C" arquitectónica */}
      <path
        d="M1 5H17V9.2H5.4V22.8H17V27H1Z"
        className="fill-[#0F5C4D] dark:fill-[#34D399]"
      />
      {/* Trazo 2: módulo "o" geométrico que encaja en la C */}
      <path
        d="M14.5 11.5H29.5V27H14.5ZM18.7 15.7V22.8H25.3V15.7Z"
        fillRule="evenodd"
        className="fill-[#10B981] dark:fill-[#A7F3D0] transition-transform duration-200 group-hover:-translate-x-[1.5px] motion-reduce:transition-none"
      />
    </g>
  );

  if (collapsed) {
    return (
      <svg
        role="img"
        aria-label="CoPlanner"
        width={height}
        height={height}
        viewBox="0 0 32 32"
        className={`block shrink-0 ${className}`}
      >
        {monogram}
      </svg>
    );
  }

  return (
    <svg
      role="img"
      aria-label="CoPlanner"
      height={height}
      viewBox="0 0 132 32"
      className={`block shrink-0 overflow-visible ${className}`}
    >
      {monogram}
      <text
        x="33.5"
        y="27"
        fontFamily="'Space Grotesk', sans-serif"
        fontWeight="600"
        fontSize="24"
        letterSpacing="-0.6"
        className="fill-neutral-950 dark:fill-white"
      >
        Planner
      </text>
    </svg>
  );
}
