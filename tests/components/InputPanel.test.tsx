import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useForm } from "@tanstack/react-form";

import InputPanel from "@/components/InputPanel";
import { taxFormOptions, type TaxFormApi } from "@/lib/taxForm";
import { fieldError } from "@/components/fields/NumberField";
import type { TaxInputs } from "@/tax/types";
import { setLocale } from "@/paraglide/runtime";
import { mockInputs } from "../test-utils/mockData";

function renderInputPanel(overrides: Partial<TaxInputs> = {}) {
  let formInstance!: TaxFormApi;

  function Wrapper() {
    const form = useForm({ ...taxFormOptions, defaultValues: { ...mockInputs, ...overrides } });
    formInstance = form;
    return <InputPanel form={formInstance} />;
  }

  render(<Wrapper />);
  return { getForm: () => formInstance };
}

describe("InputPanel", () => {
  beforeEach(() => {
    setLocale("en", { reload: false });
  });

  it("opts in to mortgage inputs and preserves empty versus zero outside income", () => {
    const { getForm } = renderInputPanel();
    expect(screen.queryByRole("spinbutton", { name: /annual interest/i })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /estimate mortgage/i }));
    expect(getForm().getFieldValue("mortgageEnabled")).toBe(true);
    expect(screen.getByRole("spinbutton", { name: /ownership share/i })).toHaveValue(100);
    const interest = screen.getByRole("spinbutton", { name: /annual interest/i });
    fireEvent.change(interest, { target: { value: "6000" } });
    expect(getForm().getFieldValue("mortgageInterest")).toBe(6000);
    const home = screen.getByRole("spinbutton", { name: /whole home value/i });
    expect(home).toHaveValue(null);
    fireEvent.change(home, { target: { value: "300000" } });
    expect(getForm().getFieldValue("mortgageHomeValue")).toBe(300000);
    fireEvent.change(home, { target: { value: "" } });
    expect(getForm().getFieldValue("mortgageHomeValue")).toBeUndefined();
    const share = screen.getByRole("spinbutton", { name: /ownership share/i });
    fireEvent.change(share, { target: { value: "50" } });
    expect(getForm().getFieldValue("mortgageOwnershipShare")).toBe(50);
    const outside = screen.getByRole("spinbutton", { name: /other income taxed outside/i });
    expect(outside).toHaveValue(null);
    fireEvent.change(outside, { target: { value: "0" } });
    expect(getForm().getFieldValue("incomeOutsideNL")).toBe(0);
    fireEvent.change(outside, { target: { value: "" } });
    expect(getForm().getFieldValue("incomeOutsideNL")).toBeUndefined();
    expect(outside).toHaveValue(null);
    fireEvent.click(screen.getByRole("checkbox", { name: /estimate mortgage/i }));
    expect(screen.queryByRole("spinbutton", { name: /annual interest/i })).toBeNull();
  });

  it("renders without crashing", () => {
    renderInputPanel();
  });

  it("shows communal tax field for BE residents", () => {
    renderInputPanel({ residentCountry: "BE" });
    // Year is the only combobox shown (resident country, civil status and Belgian region
    // dropdowns are hidden when there is only one valid option each)
    const selects = screen.getAllByRole("combobox");
    expect(selects.length).toBe(1);
    expect(screen.getByText(/municipal tax|communal tax|gemeentebelasting/i)).toBeInTheDocument();
    expect(screen.getAllByRole("spinbutton").length).toBeGreaterThanOrEqual(5);
  });

  it("updates year when dropdown is changed", () => {
    const { getForm } = renderInputPanel();
    const year = screen.getByRole("combobox", { name: /income year/i });
    fireEvent.change(year, { target: { value: "2024" } });
    expect(getForm().getFieldValue("year")).toBe(2024);
  });

  // TODO: Re-enable when NL-resident support is re-integrated
  it.skip("hides Belgian region and communal tax fields for NL residents", () => {
    renderInputPanel({
      residentCountry: "NL" as unknown as TaxInputs["residentCountry"],
    });
    const selects = screen.getAllByRole("combobox");
    expect(selects.length).toBe(3);
    expect(screen.queryByText(/municipal tax|communal tax|gemeentebelasting/i)).toBeNull();
    expect(screen.getByRole("spinbutton", { name: /sick days/i })).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton", { name: /municipal tax|communal tax/i })).toBeNull();
  });

  // TODO: Re-enable when NL-resident support is re-integrated
  it.skip("updates resident country to NL", () => {
    const { getForm } = renderInputPanel();
    const residentCountry = screen.getByRole("combobox", { name: /country of residence/i });
    fireEvent.change(residentCountry, { target: { value: "NL" } });
    expect(getForm().getFieldValue("residentCountry")).toBe("NL");
  });

  // TODO: Re-enable when multiple civil statuses are supported
  it.skip("updates civil status", () => {
    const { getForm } = renderInputPanel();
    const civilStatus = screen.getByRole("combobox", { name: /civil status/i });
    fireEvent.change(civilStatus, { target: { value: "married" } });
    expect(getForm().getFieldValue("civilStatus")).toBe("married");
  });

  // TODO: Re-enable when multiple Belgian regions are supported
  it.skip("updates belgian region", () => {
    const { getForm } = renderInputPanel({ residentCountry: "BE" });
    const belgianRegion = screen.getByRole("combobox", { name: /belgian region/i });
    fireEvent.change(belgianRegion, { target: { value: "walloon" } });
    expect(getForm().getFieldValue("belgianRegion")).toBe("walloon");
  });

  it("updates communal tax rate", () => {
    const { getForm } = renderInputPanel({ residentCountry: "BE" });
    const communalTaxRate = screen.getByRole("spinbutton", { name: /municipal tax/i });
    fireEvent.change(communalTaxRate, { target: { value: "8" } });
    expect(getForm().getFieldValue("communalTaxRate")).toBe(8);
  });

  it("updates the taxable wage", () => {
    const { getForm } = renderInputPanel();
    const wageInput = screen.getByRole("spinbutton", { name: /taxable wage/i });
    fireEvent.change(wageInput, { target: { value: "80000" } });
    expect(getForm().getFieldValue("annualStatements[0].taxableWage")).toBe(80000);
  });

  it("allows numeric fields to be cleared while editing", () => {
    const { getForm } = renderInputPanel({
      annualStatements: [{ taxableWage: 60000, wageTaxWithheld: 0 }],
    });
    const wageInput = screen.getByRole("spinbutton", { name: /taxable wage/i });

    fireEvent.change(wageInput, { target: { value: "" } });

    expect(wageInput).toHaveValue(null);
    expect(getForm().getFieldValue("annualStatements[0].taxableWage")).toBeUndefined();
  });

  it("updates daysWorkedNL", () => {
    const { getForm } = renderInputPanel();
    const daysWorkedNL = screen.getByRole("spinbutton", { name: /workdays in.*nl/i });
    fireEvent.change(daysWorkedNL, { target: { value: "150" } });
    expect(getForm().getFieldValue("daysWorkedNL")).toBe(150);
  });

  it("updates daysWorkedBE", () => {
    const { getForm } = renderInputPanel();
    const daysWorkedBE = screen.getByRole("spinbutton", { name: /days worked in.*be/i });
    fireEvent.change(daysWorkedBE, { target: { value: "30" } });
    expect(getForm().getFieldValue("daysWorkedBE")).toBe(30);
  });

  it("updates belowAOWAge when checkbox is toggled", () => {
    const { getForm } = renderInputPanel();
    const checkbox = screen.getByRole("checkbox", { name: /aow/i });
    fireEvent.click(checkbox);
    expect(getForm().getFieldValue("belowAOWAge")).toBe(false);
  });

  it("omits the 30% ruling control for Belgian-resident users", () => {
    renderInputPanel();
    expect(screen.queryByRole("checkbox", { name: /30% ruling/i })).not.toBeInTheDocument();
  });

  it("updates dependents count", () => {
    const { getForm } = renderInputPanel();
    const dependentChildren = screen.getByRole("spinbutton", { name: /dependents/i });
    fireEvent.change(dependentChildren, { target: { value: "2" } });
    expect(getForm().getFieldValue("dependentChildren")).toBe(2);
  });

  it("allows out-of-range dependents and surfaces a validation error", async () => {
    const { getForm } = renderInputPanel();
    const dependentChildren = screen.getByRole("spinbutton", { name: /dependents/i });
    fireEvent.change(dependentChildren, { target: { value: "99" } });
    // Raw form value is unclamped — clamping happens at the App layer via TaxInputSchema.parse
    expect(getForm().getFieldValue("dependentChildren")).toBe(99);
    // Zod validator marks the input as invalid. TanStack Form v2 runs validators
    // through an async pipeline even for sync schemas, so the error state lands
    // a tick after the change event rather than within the same act() flush.
    await waitFor(() => expect(dependentChildren).toHaveAttribute("aria-invalid", "true"));
  });

  it("shows total workdays count", () => {
    renderInputPanel({ daysWorkedNL: 180, daysWorkedBE: 20, daysWorkedOther: 5 });
    // 180 + 20 + 5 = 205 — shown inline as "Total workdays: 205"
    expect(screen.getByText(/205/)).toBeInTheDocument();
  });

  it("shows a warning when total workdays is zero", () => {
    renderInputPanel({ daysWorkedNL: 0, daysWorkedBE: 0, daysWorkedOther: 0 });
    expect(screen.getByText(/realistic net\/day|realistische netto\/dag/i)).toBeInTheDocument();
  });

  it("shows a warning when workdays total exceeds a typical yearly range", () => {
    renderInputPanel({ daysWorkedNL: 260, daysWorkedBE: 120, daysWorkedOther: 20 });
    expect(screen.getByText(/total workdays|totaal aantal werkdagen/i)).toBeInTheDocument();
    expect(screen.getByText(/double-check|controleer/i)).toBeInTheDocument();
  });

  it("does not show high workdays warning when total is within normal range", () => {
    renderInputPanel({ daysWorkedNL: 200, daysWorkedBE: 20, daysWorkedOther: 0 });
    expect(screen.queryByText(/double-check|controleer/i)).toBeNull();
  });

  it("includes other-country days in the social-security warning fraction", () => {
    renderInputPanel({ daysWorkedNL: 100, daysWorkedBE: 20, daysWorkedOther: 90 });

    expect(screen.getByText(/above 49% be days|meer dan 49% be-dagen/i)).toBeInTheDocument();
  });
});

describe("fieldError", () => {
  it("joins string, Error-like and nested validation messages", () => {
    expect(
      fieldError([
        "Required",
        { message: "Too low" },
        [{ message: "Must be an integer" }, "Invalid number"],
      ]),
    ).toBe("Required Too low Must be an integer Invalid number");
  });

  it("returns undefined for empty errors", () => {
    expect(fieldError(undefined)).toBeUndefined();
    expect(fieldError([])).toBeUndefined();
  });
});

describe("long field hints", () => {
  it("clamps a long hint behind a More toggle without removing it from the description", () => {
    renderInputPanel({ residentCountry: "BE" });
    const toggle = screen.getAllByRole("button", { name: /^more$/i })[0]!;
    const hintId = toggle.getAttribute("aria-controls")!;
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent(/less/i);
    expect(document.getElementById(hintId)).not.toHaveClass("line-clamp-2");
  });

  it("takes the two Dutch assessment figures and asks for the missing one", () => {
    const { getForm } = renderInputPanel();
    const tax = screen.getByRole("spinbutton", { name: /income tax on the dutch assessment/i });
    const premiums = screen.getByRole("spinbutton", { name: /premiums on the dutch assessment/i });
    expect(tax).toHaveValue(null);
    expect(premiums).toHaveValue(null);
    fireEvent.change(tax, { target: { value: "2713.34" } });
    expect(getForm().getFieldValue("assessmentIncomeTaxDue")).toBe(2713.34);
    expect(premiums).toBeInvalid();
    expect(screen.getByText(/enter both assessment figures/i)).toBeInTheDocument();
    fireEvent.change(premiums, { target: { value: "5874.66" } });
    expect(getForm().getFieldValue("assessmentPremiumsDue")).toBe(5874.66);
    expect(screen.queryByText(/enter both assessment figures/i)).toBeNull();
    fireEvent.change(tax, { target: { value: "" } });
    expect(getForm().getFieldValue("assessmentIncomeTaxDue")).toBeUndefined();
  });
});

describe("InputPanel annual statements", () => {
  beforeEach(() => {
    setLocale("en", { reload: false });
  });

  it("starts with one statement and no remove control", () => {
    renderInputPanel();
    expect(screen.getAllByRole("spinbutton", { name: /taxable wage/i })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /remove annual statement/i })).toBeNull();
    expect(screen.queryByRole("group", { name: /annual statement 1/i })).toBeNull();
  });

  it("adds a statement, focuses its wage, sums the total and removes it again", async () => {
    const { getForm } = renderInputPanel({
      annualStatements: [{ taxableWage: 40000, wageTaxWithheld: 7000 }],
    });
    fireEvent.click(screen.getByRole("button", { name: /add another annual statement/i }));

    const second = screen.getByRole("group", { name: /annual statement 2/i });
    const wage = within(second).getByRole("spinbutton", { name: /taxable wage/i });
    await waitFor(() => expect(wage).toHaveFocus());
    fireEvent.change(wage, { target: { value: "20000" } });
    expect(getForm().getFieldValue("annualStatements[1].taxableWage")).toBe(20000);
    expect(screen.getByText(/total taxable wage: €\s?60[.,]000/i)).toBeInTheDocument();

    const first = screen.getByRole("group", { name: /annual statement 1/i });
    expect(within(first).getByRole("spinbutton", { name: /wage tax withheld/i })).toHaveValue(7000);

    fireEvent.click(screen.getByRole("button", { name: "Remove annual statement 2" }));
    expect(getForm().getFieldValue("annualStatements")).toEqual([
      { taxableWage: 40000, wageTaxWithheld: 7000 },
    ]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /add another annual statement/i })).toHaveFocus(),
    );
  });

  it("stops offering more statements at the maximum", () => {
    renderInputPanel({
      annualStatements: Array.from({ length: 10 }, () => ({ taxableWage: 1, wageTaxWithheld: 0 })),
    });
    expect(screen.queryByRole("button", { name: /add another annual statement/i })).toBeNull();
  });
});

describe("InputPanel sick days", () => {
  beforeEach(() => {
    setLocale("en", { reload: false });
  });

  it("keeps one sick-day field that counts as NL until the split is opened", () => {
    const { getForm } = renderInputPanel();
    const sick = screen.getByRole("spinbutton", { name: /^sick days$/i });
    fireEvent.change(sick, { target: { value: "8" } });
    expect(getForm().getFieldValue("sickDaysNL")).toBe(8);
    expect(
      screen.queryByRole("spinbutton", { name: /scheduled in .*be or elsewhere/i }),
    ).toBeNull();

    const toggle = screen.getByRole("button", { name: /split sick days by scheduled country/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("spinbutton", { name: /scheduled in .*nl/i })).toHaveValue(8);
    const outside = screen.getByRole("spinbutton", { name: /scheduled in .*be or elsewhere/i });
    fireEvent.change(outside, { target: { value: "3" } });
    expect(getForm().getFieldValue("sickDaysOutsideNL")).toBe(3);

    // Closing the split goes back to one figure that counts every sick day as NL.
    fireEvent.click(toggle);
    expect(getForm().getFieldValue("sickDaysNL")).toBe(11);
    expect(getForm().getFieldValue("sickDaysOutsideNL")).toBe(0);
  });

  it("shows the split when sick days outside NL are already entered", () => {
    renderInputPanel({ sickDaysNL: 2, sickDaysOutsideNL: 4 });
    expect(screen.getByRole("spinbutton", { name: /scheduled in .*be or elsewhere/i })).toHaveValue(
      4,
    );
  });
});

describe("InputPanel source documents", () => {
  beforeEach(() => {
    setLocale("en", { reload: false });
  });

  it("groups the Belgian inputs under the document they come from", () => {
    renderInputPanel();
    for (const [document, field] of [
      [/health insurer/i, /health-insurance premium/i],
      [/december payslip or pension statement/i, /supplementary pension/i],
      [/service-voucher annual statement/i, /service vouchers/i],
      [/bank's annual tax statement/i, /reclaimable withholding tax/i],
    ] as const) {
      const group = screen.getByRole("group", { name: document });
      expect(within(group).getByRole("spinbutton", { name: field })).toBeInTheDocument();
    }
  });
});
