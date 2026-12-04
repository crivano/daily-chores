import { describe, expect, it } from "vitest";
import {
  formatScopesLabel,
  isAccessScope,
  mergeAccessScopes,
  normalizeAccessScopes,
  normalizeEmail,
  scopesToTaskKinds,
  validateAccessScopes,
} from "./access";

describe("access domain", () => {
  it("valida e normaliza escopos na ordem canônica sem duplicatas", () => {
    expect(isAccessScope("MEAL")).toBe(true);
    expect(isAccessScope("WORKOUT")).toBe(true);
    expect(isAccessScope("SIMPLE")).toBe(false);

    expect(normalizeAccessScopes(["WORKOUT", "MEAL", "WORKOUT", "INVALID"])).toEqual(["MEAL", "WORKOUT"]);
    expect(normalizeAccessScopes(null)).toEqual([]);

    expect(validateAccessScopes(["WORKOUT", "MEAL"])).toEqual({ ok: true, data: ["MEAL", "WORKOUT"] });
    expect(validateAccessScopes([]).ok).toBe(false);
    expect(validateAccessScopes(["SIMPLE"]).ok).toBe(false);
    expect(validateAccessScopes("MEAL").ok).toBe(false);
  });

  it("faz união de escopos e converte para TaskKind", () => {
    expect(mergeAccessScopes(["WORKOUT"], ["MEAL"])).toEqual(["MEAL", "WORKOUT"]);
    expect(mergeAccessScopes(["MEAL"], ["MEAL"])).toEqual(["MEAL"]);
    expect(scopesToTaskKinds(["WORKOUT", "MEAL"])).toEqual(["MEAL", "WORKOUT"]);
  });

  it("normaliza e valida e-mails", () => {
    expect(normalizeEmail("  Nutri@Clinica.COM.BR  ")).toBe("nutri@clinica.com.br");
    expect(normalizeEmail("invalido")).toBeNull();
    expect(normalizeEmail("a@b")).toBeNull();
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail(123)).toBeNull();
  });

  it("formata rótulos", () => {
    expect(formatScopesLabel(["MEAL"])).toBe("Refeições");
    expect(formatScopesLabel(["WORKOUT", "MEAL"])).toBe("Refeições e Treinos");
    expect(formatScopesLabel([])).toBe("");
  });
});
