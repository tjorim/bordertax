import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_INPUTS } from "@/tax/defaults";
import { VALID_YEARS } from "@/tax/constants";
import { TaxInputFields, TaxInputSchema } from "@/tax/schema";
import { getMaxDependentChildren, parseStrictTaxInputs, StrictTaxInputSchema } from "@/tax/strict";

const assessmentFields = ["assessmentIncomeTaxDue", "assessmentPremiumsDue"];

/** Optional document figures that default to 0 when left out. */
const zeroDefaultFields = ["exchangedGrossWage", "commutingAllowance"];

const singleValueFields = [
  "residentCountry",
  "civilStatus",
  "belgianRegion",
  "thirtyPercentRuling",
];

const mortgageFields = [
  "mortgageEnabled",
  "mortgageInterest",
  "mortgageOwnershipShare",
  "mortgageHomeValue",
  "incomeOutsideNL",
];

describe("strict tax input boundary", () => {
  it.each(VALID_YEARS)("agrees with the form on valid inputs in %i", (year) => {
    for (const dependentChildren of [0, getMaxDependentChildren(year)]) {
      for (const mortgageEnabled of [false, true]) {
        const input = {
          ...DEFAULT_INPUTS,
          year,
          dependentChildren,
          daysWorkedNL: 200.5,
          mortgageEnabled,
          ...(mortgageEnabled
            ? { mortgageInterest: 5000, mortgageOwnershipShare: 50, incomeOutsideNL: 0 }
            : {}),
        };
        expect(parseStrictTaxInputs(input)).toEqual(TaxInputSchema.parse(input));
      }
    }
  });

  it("requires every core field and preserves the shared field inventory", () => {
    expect(Object.keys(StrictTaxInputSchema.in.shape).sort()).toEqual(
      Object.keys(TaxInputFields).sort(),
    );
    for (const field of Object.keys(TaxInputFields).filter(
      (key) =>
        !mortgageFields.includes(key) &&
        !assessmentFields.includes(key) &&
        !zeroDefaultFields.includes(key) &&
        !singleValueFields.includes(key),
    )) {
      const input = { ...DEFAULT_INPUTS } as Record<string, unknown>;
      delete input[field];
      expect(() => parseStrictTaxInputs(input)).toThrow(field);
    }
  });

  it("defaults the optional wage-base figures to 0 and rejects negative amounts", () => {
    const input = { ...DEFAULT_INPUTS } as Record<string, unknown>;
    for (const field of zeroDefaultFields) delete input[field];
    const parsed = parseStrictTaxInputs(input);
    expect(parsed.exchangedGrossWage).toBe(0);
    expect(parsed.commutingAllowance).toBe(0);
    expect(() => parseStrictTaxInputs({ ...input, commutingAllowance: -1 })).toThrow(
      "commutingAllowance",
    );
  });

  it("defaults the fields that have a single legal value and still rejects other values", () => {
    const input = { ...DEFAULT_INPUTS } as Record<string, unknown>;
    for (const field of singleValueFields) delete input[field];
    expect(parseStrictTaxInputs(input)).toEqual(parseStrictTaxInputs(DEFAULT_INPUTS));
    expect(() => parseStrictTaxInputs({ ...input, residentCountry: "NL" })).toThrow(
      "residentCountry",
    );
    expect(() => parseStrictTaxInputs({ ...input, thirtyPercentRuling: true })).toThrow(
      "thirtyPercentRuling",
    );
  });

  it("needs one to ten annual statements, each with both figures", () => {
    const statement = { taxableWage: 1000, wageTaxWithheld: 0 };
    expect(() => parseStrictTaxInputs({ ...DEFAULT_INPUTS, annualStatements: [] })).toThrow(
      "annualStatements: provide at least 1 entry",
    );
    expect(() =>
      parseStrictTaxInputs({ ...DEFAULT_INPUTS, annualStatements: Array(11).fill(statement) }),
    ).toThrow("annualStatements: at most 10 entries supported");
    expect(() =>
      parseStrictTaxInputs({ ...DEFAULT_INPUTS, annualStatements: [{ taxableWage: 1000 }] }),
    ).toThrow("annualStatements.0.wageTaxWithheld");
    expect(() =>
      parseStrictTaxInputs({
        ...DEFAULT_INPUTS,
        annualStatements: [{ ...statement, employer: "x" }],
      }),
    ).toThrow("unsupported fields employer");
  });

  it("rejects invalid types, non-finite numbers, and negative numeric fields", () => {
    for (const [field, value] of Object.entries(DEFAULT_INPUTS)) {
      expect(() => parseStrictTaxInputs({ ...DEFAULT_INPUTS, [field]: null })).toThrow(field);
      if (typeof value === "number" && field !== "year") {
        for (const invalid of [NaN, Infinity, -Infinity, -1, "1"]) {
          expect(() => parseStrictTaxInputs({ ...DEFAULT_INPUTS, [field]: invalid })).toThrow(
            field,
          );
        }
      }
    }
    for (const field of mortgageFields.slice(1)) {
      for (const invalid of [NaN, Infinity, -Infinity, -1, "1", null]) {
        expect(() =>
          parseStrictTaxInputs({ ...DEFAULT_INPUTS, mortgageEnabled: true, [field]: invalid }),
        ).toThrow(field);
      }
    }
  });

  it.each([
    ["year", 2027],
    ["residentCountry", "NL"],
    ["civilStatus", "married"],
    ["belgianRegion", "walloon"],
    ["dependentChildren", 1.5],
    ["dependentChildren", 11],
    ["communalTaxRate", 15.01],
    ["thirtyPercentRuling", true],
    ["extraField", true],
  ])("rejects unsupported %s=%s", (field, value) => {
    expect(() => parseStrictTaxInputs({ ...DEFAULT_INPUTS, [field]: value })).toThrow(field);
  });

  it.each(VALID_YEARS)("checks the child limit in %i", (year) => {
    const max = getMaxDependentChildren(year);
    expect(
      StrictTaxInputSchema.safeParse({ ...DEFAULT_INPUTS, year, dependentChildren: max }).success,
    ).toBe(true);
    expect(() =>
      parseStrictTaxInputs({ ...DEFAULT_INPUTS, year, dependentChildren: max + 1 }),
    ).toThrow("dependentChildren");
  });

  it.each([
    [2024, 366],
    [2025, 365],
  ])("includes sick days in the %i day limit", (year, max) => {
    const input = {
      ...DEFAULT_INPUTS,
      year,
      daysWorkedNL: max - 3,
      daysWorkedBE: 1,
      daysWorkedOther: 1,
      sickDaysNL: 0.5,
      sickDaysOutsideNL: 0.5,
    };
    expect(parseStrictTaxInputs(input)).toEqual(input);
    for (const field of [
      "daysWorkedNL",
      "daysWorkedBE",
      "daysWorkedOther",
      "sickDaysNL",
      "sickDaysOutsideNL",
    ] as const) {
      expect(() => parseStrictTaxInputs({ ...input, [field]: input[field] + 0.5 })).toThrow(field);
    }
    expect(() => parseStrictTaxInputs({ ...input, sickDaysNL: 0, daysWorkedNL: max })).toThrow(
      "daysWorkedNL",
    );
  });

  it("makes mortgage defaults explicit without treating missing outside income as zero", () => {
    const { mortgageEnabled: _enabled, ...core } = DEFAULT_INPUTS;
    expect(parseStrictTaxInputs(core)).toEqual(DEFAULT_INPUTS);
    expect(parseStrictTaxInputs({ ...core, mortgageEnabled: true })).toEqual({
      ...core,
      mortgageEnabled: true,
      mortgageInterest: 0,
      mortgageOwnershipShare: 100,
    });
    for (const field of mortgageFields.slice(1)) {
      expect(() => parseStrictTaxInputs({ ...core, [field]: 0 })).toThrow(field);
      expect(() => parseStrictTaxInputs({ ...core, mortgageEnabled: false, [field]: 0 })).toThrow(
        field,
      );
    }
    expect(() =>
      parseStrictTaxInputs({ ...core, mortgageEnabled: true, mortgageOwnershipShare: 100.01 }),
    ).toThrow("mortgageOwnershipShare");
    for (const mortgageOwnershipShare of [0, 100]) {
      expect(
        parseStrictTaxInputs({ ...core, mortgageEnabled: true, mortgageOwnershipShare })
          .mortgageOwnershipShare,
      ).toBe(mortgageOwnershipShare);
    }
  });

  it("accepts communal tax endpoints", () => {
    for (const communalTaxRate of [0, 15]) {
      expect(parseStrictTaxInputs({ ...DEFAULT_INPUTS, communalTaxRate }).communalTaxRate).toBe(
        communalTaxRate,
      );
    }
  });

  describe("Dutch assessment figures", () => {
    const both = { assessmentIncomeTaxDue: 2713.34, assessmentPremiumsDue: 5874.66 };

    it("are optional and accepted together", () => {
      expect(parseStrictTaxInputs(DEFAULT_INPUTS)).not.toHaveProperty("assessmentIncomeTaxDue");
      expect(parseStrictTaxInputs({ ...DEFAULT_INPUTS, ...both })).toMatchObject(both);
      expect(
        parseStrictTaxInputs({
          ...DEFAULT_INPUTS,
          assessmentIncomeTaxDue: 0,
          assessmentPremiumsDue: 0,
        }),
      ).toMatchObject({ assessmentIncomeTaxDue: 0, assessmentPremiumsDue: 0 });
    });

    it.each(assessmentFields)("rejects %s without its counterpart", (field) => {
      const other = assessmentFields.find((f) => f !== field)!;
      expect(() => parseStrictTaxInputs({ ...DEFAULT_INPUTS, [field]: 100 })).toThrow(other);
    });

    it.each(assessmentFields)("rejects negative or non-finite %s", (field) => {
      for (const invalid of [-1, NaN, Infinity, "1", null]) {
        expect(() =>
          parseStrictTaxInputs({ ...DEFAULT_INPUTS, ...both, [field]: invalid }),
        ).toThrow(field);
      }
    });

    it("keeps a lone value in the lenient form schema, which the engine then ignores", () => {
      const parsed = TaxInputSchema.parse({ ...DEFAULT_INPUTS, assessmentIncomeTaxDue: 100 });
      expect(parsed.assessmentIncomeTaxDue).toBe(100);
      expect(parsed.assessmentPremiumsDue).toBeUndefined();
      expect(TaxInputSchema.parse({ ...DEFAULT_INPUTS, assessmentPremiumsDue: -5 })).toMatchObject({
        assessmentPremiumsDue: 0,
      });
      expect(
        TaxInputSchema.parse({ ...DEFAULT_INPUTS, assessmentPremiumsDue: "lots" })
          .assessmentPremiumsDue,
      ).toBeUndefined();
    });
  });
});
