import { describe, expect, it } from "vitest";
import { isStateAllowed, selectableStates, toggleState } from "./states";
import { KIND_FIXED_STATES, effectiveAllowedStates, fixedStatesOf, isTaskKind } from "./taskKind";

describe("tipos de tarefa e estados amarrados", () => {
  it("MEDICATION é um tipo válido", () => {
    expect(isTaskKind("MEDICATION")).toBe(true);
  });

  it("SIMPLE não fixa estados; tipo desconhecido degrada para SIMPLE", () => {
    expect(fixedStatesOf("SIMPLE")).toBeNull();
    expect(fixedStatesOf("OUTRO")).toBeNull();
    expect(fixedStatesOf(undefined)).toBeNull();
  });

  it("estados fixos por tipo", () => {
    expect(KIND_FIXED_STATES.MEDICATION).toEqual(["DONE", "CANCELLED"]);
    expect(KIND_FIXED_STATES.WORKOUT).toEqual(["DONE", "CANCELLED"]);
    expect(KIND_FIXED_STATES.MEAL).toEqual(["DONE", "HAPPY", "SAD", "BOMB", "CANCELLED"]);
  });

  it("effectiveAllowedStates: SIMPLE usa o gravado; os demais ignoram o gravado", () => {
    expect(effectiveAllowedStates("SIMPLE", [])).toBeNull();
    expect(effectiveAllowedStates("SIMPLE", ["BOMB"])).toEqual(["BOMB"]);
    // Tarefas legadas sem restrição (ou com outra lista) passam a obedecer o tipo.
    expect(effectiveAllowedStates("MEDICATION", [])).toEqual(["DONE", "CANCELLED"]);
    expect(effectiveAllowedStates("WORKOUT", ["HAPPY", "BOMB"])).toEqual(["DONE", "CANCELLED"]);
    expect(effectiveAllowedStates("MEAL", [])).toEqual(["DONE", "HAPPY", "SAD", "BOMB", "CANCELLED"]);
  });

  it("efeitos no controle: remédio só alterna feito/cancelado; refeição aceita bomba", () => {
    const med = effectiveAllowedStates("MEDICATION", []);
    expect(selectableStates(med)).toEqual(["NONE", "DONE", "CANCELLED"]);
    expect(toggleState("NONE", med)).toBe("DONE");
    const meal = effectiveAllowedStates("MEAL", []);
    expect(isStateAllowed(meal, "BOMB")).toBe(true);
    expect(isStateAllowed(med, "BOMB")).toBe(false);
    expect(isStateAllowed(meal, "HAPPY")).toBe(true);
    expect(selectableStates(meal).at(-1)).toBe("CANCELLED");
    expect(selectableStates(meal)).not.toContain("INDIFFERENT");
  });

  it("a lista devolvida é uma cópia (mutar não altera a constante)", () => {
    const a = effectiveAllowedStates("MEDICATION", []);
    a!.push("BOMB");
    expect(KIND_FIXED_STATES.MEDICATION).toEqual(["DONE", "CANCELLED"]);
  });
});
