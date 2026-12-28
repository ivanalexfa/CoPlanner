import { describe, expect, it } from "vitest";
import {
  getNumberedListIndex,
  isBlockContentEmpty,
  isListBlockType,
} from "@/components/editor/types";

describe("Listas en el editor de bloques", () => {
  it("reconoce correctamente los tipos de lista", () => {
    expect(isListBlockType("bullet_list")).toBe(true);
    expect(isListBlockType("numbered_list")).toBe(true);
    expect(isListBlockType("todo")).toBe(true);
    expect(isListBlockType("paragraph")).toBe(false);
    expect(isListBlockType("heading_1")).toBe(false);
  });

  it("inicia siempre en 1 cada lista numerada contigua sin usar el índice global del bloque", () => {
    const blocks = [
      { type: "heading_1" as const },
      { type: "paragraph" as const },
      { type: "bullet_list" as const },
      { type: "numbered_list" as const }, // índice global 3, debe ser 1
      { type: "numbered_list" as const }, // debe ser 2
      { type: "numbered_list" as const }, // debe ser 3
      { type: "paragraph" as const },
      { type: "numbered_list" as const }, // nueva lista: debe reiniciar en 1
      { type: "numbered_list" as const }, // debe ser 2
    ];

    expect(getNumberedListIndex(blocks, 3)).toBe(1);
    expect(getNumberedListIndex(blocks, 4)).toBe(2);
    expect(getNumberedListIndex(blocks, 5)).toBe(3);
    expect(getNumberedListIndex(blocks, 7)).toBe(1);
    expect(getNumberedListIndex(blocks, 8)).toBe(2);
  });

  it("detecta contenido vacío de bloque incluyendo etiquetas HTML y &nbsp;", () => {
    expect(isBlockContentEmpty("")).toBe(true);
    expect(isBlockContentEmpty(null)).toBe(true);
    expect(isBlockContentEmpty("<p></p>")).toBe(true);
    expect(isBlockContentEmpty("<p>   &nbsp;  </p>")).toBe(true);
    expect(isBlockContentEmpty("<p>Elemento 1</p>")).toBe(false);
  });
});
