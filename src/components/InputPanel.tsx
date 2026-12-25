import { DistributionSegment } from "@/components/ui/distribution-segment";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  CalendarDaysIcon,
  ChevronDownIcon,
  EyeOffIcon,
  FileTextIcon,
  FilesIcon,
  HouseIcon,
  InfoIcon,
  LandmarkIcon,
  PlusIcon,
  Trash2Icon,
  UserIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useEffect, useState } from "react";
import { useSelector } from "@tanstack/react-form";
import { cn } from "@/lib/utils";
import { z } from "zod";

import { VALID_YEARS, isThirtyPercentRulingSupportedResident } from "../tax/constants";
import type { TaxFormApi } from "../lib/taxForm";
import type { TaxInputs } from "../tax/types";
import { BELGIAN_CODES, MAX_ANNUAL_STATEMENTS } from "../tax/schema";
import { sumAnnualStatements } from "../tax/statements";
import { getMaxDaysInYear, getNLFractions, getTotalWorkdays } from "../tax/workdays";
import { yearParams } from "@/tax/assessmentYear";
import * as m from "../paraglide/messages.js";
import { CheckboxField } from "./fields/CheckboxField";
import { CurrencyField, NumberField, fieldError } from "./fields/NumberField";
import { CodeBadge } from "./CodeBadge";
import { ExportInputsButton, ImportInputsButton } from "./InputFileControls";
import { DEFAULT_INPUTS, EMPTY_ANNUAL_STATEMENT } from "../tax/defaults";
import { fmt } from "./format";

interface Props {
  form: TaxFormApi;
}

type BelgianDocumentKey = keyof typeof BELGIAN_CODES;
type BelgianDocumentField = {
  key: BelgianDocumentKey;
  document: string;
  label: string;
  codeDescription: string;
  hint?: string;
};

const allowEmptyNumber = (handleChange: (value: number) => void) => (value: number | undefined) =>
  handleChange(value as number);

const addStatementId = "add-annual-statement";
/** The first statement keeps the id the single wage field always had. */
const statementInputId = (index: number) =>
  index === 0 ? "taxable-wage" : `taxable-wage-${index + 1}`;

export default function InputPanel({ form }: Props) {
  const [showFormulas, setShowFormulas] = useState(false);
  const residentCountry = useSelector(form.atom, (s) => s.values.residentCountry);
  const hasSickDaysOutsideNL = useSelector(form.atom, (s) => (s.values.sickDaysOutsideNL ?? 0) > 0);
  const serviceVouchersAbolished = useSelector(form.atom, (s) => s.values.year >= 2025);
  const [sickSplitOpen, setSickSplitOpen] = useState(false);
  // A split entered elsewhere (an imported file) stays visible.
  const showSickSplit = sickSplitOpen || hasSickDaysOutsideNL;
  // Adding or removing a statement moves focus to the field or button that takes its place,
  // once the re-render has put it in the DOM.
  const [focusRequest, setFocusRequest] = useState<{ id: string; seq: number } | null>(null);
  const setFocusTarget = (id: string) =>
    setFocusRequest((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }));
  useEffect(() => {
    if (focusRequest === null) return;
    document.getElementById(focusRequest.id)?.focus();
  }, [focusRequest]);

  return (
    <Accordion
      defaultValue={["situation", "statements", "workdays", "documents", "assessment", "mortgage"]}
      multiple
    >
      {/* ── Section 1: Situation ─────────────────────────────── */}
      <AccordionItem value="situation">
        <AccordionTrigger>
          <UserIcon aria-hidden="true" className="inline size-4 shrink-0 align-text-bottom me-2" />
          {m.input_personal_situation()}
        </AccordionTrigger>
        <AccordionContent>
          <FieldGroup className="grid grid-cols-12">
            <form.Field name="year">
              {(field) => (
                <Field className="col-span-12 table:col-span-6">
                  <FieldLabel htmlFor="tax-year">{m.input_income_year()}</FieldLabel>
                  <NativeSelect
                    id="tax-year"
                    value={field.value}
                    onChange={(e) =>
                      field.handleChange(Number(e.target.value) as TaxInputs["year"])
                    }
                    onBlur={field.handleBlur}
                  >
                    {VALID_YEARS.map((y) => (
                      <NativeSelectOption key={y} value={y}>
                        {m.year_with_assessment(yearParams(y))}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <FieldDescription className="mt-1">
                    {m.input_income_year_hint(yearParams(field.value))}
                  </FieldDescription>
                </Field>
              )}
            </form.Field>

            <form.Field
              name="dependentChildren"
              validators={[{ run: z.number().int().min(0).max(10), triggers: ["change"] }]}
            >
              {(field) => {
                const err = fieldError(field.errors);
                return (
                  <div className="col-span-12 table:col-span-6">
                    <NumberField
                      id="dependent-children"
                      label={m.input_dependents()}
                      min={0}
                      max={10}
                      value={field.value}
                      onChange={allowEmptyNumber(field.handleChange)}
                      onBlur={field.handleBlur}
                      error={err}
                    />
                  </div>
                );
              }}
            </form.Field>

            <form.Field name="belowAOWAge">
              {(field) => (
                <div className="col-span-12">
                  <CheckboxField
                    id="aow-age"
                    label={m.input_below_aow_age()}
                    checked={field.value}
                    onCheckedChange={(checked) => field.handleChange(checked)}
                  />
                </div>
              )}
            </form.Field>

            {residentCountry === "BE" && (
              <>
                <form.Field
                  name="communalTaxRate"
                  validators={[{ run: z.number().min(0).max(15), triggers: ["change"] }]}
                >
                  {(field) => {
                    const err = fieldError(field.errors);
                    return (
                      <div className="col-span-12 table:col-span-6">
                        <NumberField
                          id="communal-tax-rate"
                          label={
                            <>
                              {m.input_municipal_tax()}{" "}
                              <Badge variant="label" className="ms-1">
                                %
                              </Badge>
                            </>
                          }
                          min={0}
                          max={15}
                          step={0.1}
                          value={field.value}
                          onChange={allowEmptyNumber(field.handleChange)}
                          onBlur={field.handleBlur}
                          hint={m.input_municipal_tax_hint()}
                          hintId="communal-tax-hint"
                          error={err}
                        />
                      </div>
                    );
                  }}
                </form.Field>
              </>
            )}

            {isThirtyPercentRulingSupportedResident(residentCountry) && (
              <form.Field name="thirtyPercentRuling">
                {(field) => (
                  <div className="col-span-12">
                    <CheckboxField
                      id="thirty-ruling"
                      label={m.input_thirty_percent_ruling()}
                      checked={field.value}
                      onCheckedChange={(checked) => field.handleChange(checked)}
                      aria-describedby="thirty-ruling-hint"
                    />
                    <FieldDescription id="thirty-ruling-hint" className="mt-1">
                      {m.input_thirty_percent_ruling_hint()}
                    </FieldDescription>
                  </div>
                )}
              </form.Field>
            )}
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>

      {/* ── Section 2: Annual tax statements (jaaropgaven) ───── */}
      <AccordionItem value="statements">
        <AccordionTrigger>
          <FileTextIcon
            aria-hidden="true"
            className="inline size-4 shrink-0 align-text-bottom me-2"
          />
          {m.input_section_statements()}
        </AccordionTrigger>
        <AccordionContent>
          <FieldGroup>
            <div>
              <FieldDescription className="mt-1">
                {m.input_income_not_persisted_hint()}
              </FieldDescription>
              <FieldDescription className="mt-1">{m.file_privacy_note()}</FieldDescription>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ExportInputsButton getInputs={() => form.state.values} />
                <ImportInputsButton
                  label={m.file_import()}
                  successMessage={(year) => m.file_imported(yearParams(year))}
                  onLoad={(imported) => form.reset({ ...DEFAULT_INPUTS, ...imported })}
                />
              </div>
            </div>

            <form.ArrayField name="annualStatements">
              {(listField) => {
                const several = listField.value.length > 1;
                return (
                  <>
                    {listField.value.map((_, index) => {
                      const number = index + 1;
                      const fields = (
                        <>
                          <form.Field
                            name={`annualStatements[${index}].taxableWage`}
                            validators={[{ run: z.number().min(0), triggers: ["change"] }]}
                          >
                            {(field) => (
                              <CurrencyField
                                id={statementInputId(index)}
                                label={m.input_taxable_wage()}
                                min={0}
                                value={field.value}
                                onChange={allowEmptyNumber(field.handleChange)}
                                onBlur={field.handleBlur}
                                hint={index === 0 ? m.input_taxable_wage_hint() : undefined}
                                hintId={index === 0 ? "taxable-wage-hint" : undefined}
                                error={fieldError(field.errors)}
                              />
                            )}
                          </form.Field>
                          <form.Field
                            name={`annualStatements[${index}].wageTaxWithheld`}
                            validators={[{ run: z.number().min(0), triggers: ["change"] }]}
                          >
                            {(field) => (
                              <CurrencyField
                                id={
                                  index === 0 ? "wage-tax-withheld" : `wage-tax-withheld-${number}`
                                }
                                label={m.input_wage_tax_withheld()}
                                min={0}
                                value={field.value}
                                onChange={allowEmptyNumber(field.handleChange)}
                                onBlur={field.handleBlur}
                                hint={index === 0 ? m.input_wage_tax_withheld_hint() : undefined}
                                hintId={index === 0 ? "wage-tax-withheld-hint" : undefined}
                                error={fieldError(field.errors)}
                              />
                            )}
                          </form.Field>
                        </>
                      );
                      // One statement is the plain case: no legend and nothing to remove.
                      if (!several) return <FieldGroup key={index}>{fields}</FieldGroup>;
                      return (
                        <FieldSet key={index} className="rounded-md border border-border-soft p-3">
                          <FieldLegend className="px-1">
                            {m.input_statement_title({ number })}
                          </FieldLegend>
                          {fields}
                          <Button
                            variant="ghost"
                            size="xs"
                            className="w-fit"
                            onClick={() => {
                              listField.removeValue(index);
                              setFocusTarget(addStatementId);
                            }}
                          >
                            <Trash2Icon aria-hidden="true" />
                            {m.input_statement_remove({ number })}
                          </Button>
                        </FieldSet>
                      );
                    })}
                    {several && (
                      <form.Subscribe
                        selector={(s) => sumAnnualStatements(s.values.annualStatements).taxableWage}
                      >
                        {(totalWage) => (
                          <FieldDescription role="status" className="text-text">
                            {m.input_statements_total({
                              amount: fmt(totalWage),
                            })}
                          </FieldDescription>
                        )}
                      </form.Subscribe>
                    )}
                    {listField.value.length < MAX_ANNUAL_STATEMENTS && (
                      <div className="flex flex-col gap-1">
                        <Button
                          id={addStatementId}
                          variant="outline-secondary"
                          size="sm"
                          className="w-fit"
                          aria-describedby="add-statement-hint"
                          onClick={() => {
                            const index = listField.value.length;
                            listField.pushValue({ ...EMPTY_ANNUAL_STATEMENT });
                            setFocusTarget(statementInputId(index));
                          }}
                        >
                          <PlusIcon aria-hidden="true" />
                          {m.input_statement_add()}
                        </Button>
                        <FieldDescription id="add-statement-hint">
                          {m.input_statement_add_hint()}
                        </FieldDescription>
                      </div>
                    )}
                  </>
                );
              }}
            </form.ArrayField>
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>

      {/* ── Section 3: Workday record ────────────────────────── */}
      <AccordionItem value="workdays">
        <AccordionTrigger>
          <CalendarDaysIcon
            aria-hidden="true"
            className="inline size-4 shrink-0 align-text-bottom me-2"
          />
          {m.input_section_workdays()}
        </AccordionTrigger>
        <AccordionContent>
          <FieldGroup className="grid grid-cols-12">
            <form.Field
              name="daysWorkedNL"
              validators={[{ run: z.number().min(0), triggers: ["change"] }]}
            >
              {(field) => (
                <div className="col-span-12 table:col-span-6">
                  <NumberField
                    id="days-worked-nl"
                    label={m.input_workdays_nl()}
                    min={0}
                    value={field.value}
                    onChange={allowEmptyNumber(field.handleChange)}
                    onBlur={field.handleBlur}
                    hint={m.input_workdays_nl_hint()}
                    hintId="workdays-nl-hint"
                    error={fieldError(field.errors)}
                  />
                </div>
              )}
            </form.Field>

            <form.Field
              name="daysWorkedBE"
              validators={[{ run: z.number().min(0), triggers: ["change"] }]}
            >
              {(field) => (
                <div className="col-span-12 table:col-span-6">
                  <NumberField
                    id="days-worked-be"
                    label={m.input_workdays_be()}
                    min={0}
                    value={field.value}
                    onChange={allowEmptyNumber(field.handleChange)}
                    onBlur={field.handleBlur}
                    hint={m.input_workdays_be_hint()}
                    hintId="workdays-be-hint"
                    error={fieldError(field.errors)}
                  />
                </div>
              )}
            </form.Field>

            <form.Field
              name="daysWorkedOther"
              validators={[{ run: z.number().min(0), triggers: ["change"] }]}
            >
              {(field) => (
                <div className="col-span-12 table:col-span-6">
                  <NumberField
                    id="daysWorkedOther"
                    label={m.input_workdays_other()}
                    min={0}
                    value={field.value}
                    onChange={allowEmptyNumber(field.handleChange)}
                    onBlur={field.handleBlur}
                    hint={m.input_workdays_other_hint()}
                    hintId="days-other-hint"
                    error={fieldError(field.errors)}
                  />
                </div>
              )}
            </form.Field>

            <form.Field
              name="sickDaysNL"
              validators={[{ run: z.number().min(0), triggers: ["change"] }]}
            >
              {(field) => (
                <div className="col-span-12 table:col-span-6">
                  <NumberField
                    id="sickDays"
                    label={showSickSplit ? m.input_sick_days_nl() : m.input_sick_days()}
                    min={0}
                    value={field.value}
                    onChange={allowEmptyNumber(field.handleChange)}
                    onBlur={field.handleBlur}
                    hint={m.input_sick_days_hint()}
                    hintId="sick-days-hint"
                    error={fieldError(field.errors)}
                  />
                </div>
              )}
            </form.Field>

            <Collapsible
              className="col-span-12 flex flex-col gap-4"
              open={showSickSplit}
              onOpenChange={(open) => {
                // Closing the split goes back to one figure: every sick day counts as an NL day.
                const { sickDaysNL = 0, sickDaysOutsideNL = 0 } = form.state.values;
                if (!open && sickDaysOutsideNL > 0) {
                  form.setFieldValue("sickDaysNL", sickDaysNL + sickDaysOutsideNL);
                  form.setFieldValue("sickDaysOutsideNL", 0);
                }
                setSickSplitOpen(open);
              }}
            >
              <CollapsibleTrigger
                render={<Button variant="link" size="xs" className="w-fit px-0 text-text-muted" />}
              >
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn("transition-transform", showSickSplit && "rotate-180")}
                />
                {m.input_sick_days_split()}
              </CollapsibleTrigger>
              <CollapsibleContent>
                <form.Field
                  name="sickDaysOutsideNL"
                  validators={[{ run: z.number().min(0), triggers: ["change"] }]}
                >
                  {(field) => (
                    <NumberField
                      id="sick-days-outside-nl"
                      label={m.input_sick_days_outside_nl()}
                      min={0}
                      value={field.value}
                      onChange={allowEmptyNumber(field.handleChange)}
                      onBlur={field.handleBlur}
                      hint={m.input_sick_days_outside_nl_hint()}
                      hintId="sick-days-outside-nl-hint"
                      error={fieldError(field.errors)}
                    />
                  )}
                </form.Field>
              </CollapsibleContent>
            </Collapsible>

            <form.Subscribe
              selector={(s) => ({
                year: s.values.year,
                daysWorkedNL: s.values.daysWorkedNL,
                daysWorkedBE: s.values.daysWorkedBE,
                daysWorkedOther: s.values.daysWorkedOther,
                sickDaysNL: s.values.sickDaysNL,
                sickDaysOutsideNL: s.values.sickDaysOutsideNL,
              })}
            >
              {(workdays) => {
                const totalWorkdays = getTotalWorkdays(workdays);
                const maxWorkdaysInYear = getMaxDaysInYear(workdays.year);
                const { beFraction } = getNLFractions(workdays);
                const daysWorkedNL = workdays.daysWorkedNL ?? 0;
                const daysWorkedBE = workdays.daysWorkedBE ?? 0;
                const daysWorkedOther = workdays.daysWorkedOther ?? 0;

                const nlBarW =
                  maxWorkdaysInYear > 0
                    ? Math.min(100, (daysWorkedNL / maxWorkdaysInYear) * 100)
                    : 0;
                const beBarW =
                  maxWorkdaysInYear > 0
                    ? Math.min(100 - nlBarW, (daysWorkedBE / maxWorkdaysInYear) * 100)
                    : 0;
                const otherBarW =
                  maxWorkdaysInYear > 0
                    ? Math.min(100 - nlBarW - beBarW, (daysWorkedOther / maxWorkdaysInYear) * 100)
                    : 0;

                return (
                  <div className="col-span-12">
                    <div
                      className={cn(
                        "bt-workday-bar",
                        totalWorkdays > maxWorkdaysInYear && "bt-workday-bar--over",
                      )}
                      role="img"
                      aria-label={`${m.input_workdays_total()} ${totalWorkdays}`}
                    >
                      {nlBarW > 0 && (
                        <DistributionSegment
                          className="bt-workday-bar__seg bt-workday-bar__seg--nl"
                          percent={nlBarW}
                        >
                          {nlBarW > 14 && (
                            <span className="bt-workday-bar__label">{daysWorkedNL}</span>
                          )}
                        </DistributionSegment>
                      )}
                      {beBarW > 0 && (
                        <DistributionSegment
                          className="bt-workday-bar__seg bt-workday-bar__seg--be"
                          percent={beBarW}
                        >
                          {beBarW > 10 && (
                            <span className="bt-workday-bar__label">{daysWorkedBE}</span>
                          )}
                        </DistributionSegment>
                      )}
                      {otherBarW > 0 && (
                        <DistributionSegment
                          className="bt-workday-bar__seg bt-workday-bar__seg--other"
                          percent={otherBarW}
                        />
                      )}
                    </div>
                    <FieldDescription
                      role="status"
                      className={cn(
                        "mt-1",
                        totalWorkdays === 0 || totalWorkdays > maxWorkdaysInYear
                          ? "text-warning"
                          : "text-text-muted",
                      )}
                    >
                      {m.input_workdays_total()} {totalWorkdays}
                      {totalWorkdays === 0 && ` — ${m.input_workdays_total_zero_warning()}`}
                      {totalWorkdays > maxWorkdaysInYear &&
                        ` — ${m.input_workdays_total_high_warning()}`}
                    </FieldDescription>
                    <FieldDescription className="mt-1">
                      {m.input_workdays_typical()}
                    </FieldDescription>
                    {residentCountry === "BE" && totalWorkdays > 0 && beFraction >= 0.5 && (
                      <Alert variant="warning" className="mt-2 py-2 text-sm mb-0">
                        {m.input_social_security_above_50()}
                      </Alert>
                    )}
                    {residentCountry === "BE" &&
                      totalWorkdays > 0 &&
                      beFraction >= 0.25 &&
                      beFraction < 0.5 && (
                        <Alert variant="info" className="mt-2 py-2 text-sm mb-0">
                          {m.input_social_security_kaderakkoord()}
                        </Alert>
                      )}
                  </div>
                );
              }}
            </form.Subscribe>

            <div className="col-span-12">
              <Button
                variant="outline-secondary"
                size="sm"
                onClick={() => setShowFormulas((v) => !v)}
                aria-expanded={showFormulas}
                aria-controls="formulas-panel"
              >
                {showFormulas ? (
                  <EyeOffIcon aria-hidden="true" className="size-4" />
                ) : (
                  <InfoIcon aria-hidden="true" className="size-4" />
                )}
                {showFormulas ? m.hide_formulas() : m.show_formulas()}
              </Button>
              {showFormulas && (
                <div
                  id="formulas-panel"
                  role="region"
                  aria-label={m.formulas_panel_label()}
                  className="mt-2 text-sm text-text-muted border border-border rounded-md p-2"
                >
                  <p className="mb-1">{m.summary_sourcing_nl_formula()}</p>
                  <p className="mb-0">{m.summary_sourcing_be_formula()}</p>
                </div>
              )}
            </div>
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>
      {/* ── Section 4: Other documents (Belgian return) ──────── */}
      {residentCountry === "BE" && (
        <AccordionItem value="documents">
          <AccordionTrigger>
            <FilesIcon
              aria-hidden="true"
              className="inline size-4 shrink-0 align-text-bottom me-2"
            />
            {m.input_section_documents()}
          </AccordionTrigger>
          <AccordionContent>
            <FieldGroup>
              {(
                [
                  {
                    key: "healthInsurancePremium",
                    document: m.input_document_health_insurer(),
                    label: m.input_health_insurance_premium(),
                    codeDescription: m.code_desc_1257(),
                    hint: m.input_health_insurance_premium_hint(),
                  },
                  {
                    key: "supplementaryPension",
                    document: m.input_document_pension(),
                    label: m.input_supplementary_pension(),
                    codeDescription: m.code_desc_1285(),
                    hint: m.input_supplementary_pension_hint(),
                  },
                  {
                    key: "exchangedGrossWage",
                    document: m.input_document_pension(),
                    label: m.input_exchanged_gross_wage(),
                    codeDescription: m.code_desc_1250(),
                    hint: m.input_exchanged_gross_wage_hint(),
                  },
                  {
                    key: "commutingAllowance",
                    document: m.input_document_pension(),
                    label: m.input_commuting_allowance(),
                    codeDescription: m.code_desc_1254(),
                    hint: m.input_commuting_allowance_hint(),
                  },
                  {
                    key: "serviceVouchers",
                    document: m.input_document_service_vouchers(),
                    label: m.input_service_vouchers(),
                    codeDescription: m.code_desc_3364(),
                    hint: serviceVouchersAbolished
                      ? m.input_service_vouchers_hint_abolished()
                      : undefined,
                  },
                  {
                    key: "reclaimableWithholdingTax",
                    document: m.input_document_bank(),
                    label: m.input_reclaimable_withholding_tax(),
                    codeDescription: m.code_desc_1437(),
                    hint: m.input_reclaimable_withholding_tax_hint(),
                  },
                ] as const satisfies readonly BelgianDocumentField[]
              )
                // Inputs read from the same document share one group under its name.
                .reduce<{ document: string; fields: BelgianDocumentField[] }[]>(
                  (groups, fieldDef) => {
                    const group = groups.find((entry) => entry.document === fieldDef.document);
                    if (group) group.fields.push(fieldDef);
                    else groups.push({ document: fieldDef.document, fields: [fieldDef] });
                    return groups;
                  },
                  [],
                )
                .map((group) => (
                  <FieldSet key={group.document} className="gap-2">
                    <FieldLegend variant="label" className="mb-0 text-text-muted">
                      {group.document}
                    </FieldLegend>
                    {group.fields.map((fieldDef) => (
                      <form.Field
                        key={fieldDef.key}
                        name={fieldDef.key}
                        validators={[{ run: z.number().min(0), triggers: ["change"] }]}
                      >
                        {(field) => (
                          <CurrencyField
                            id={fieldDef.key}
                            label={
                              <>
                                {fieldDef.label}
                                <CodeBadge
                                  code={BELGIAN_CODES[fieldDef.key]}
                                  description={fieldDef.codeDescription}
                                />
                              </>
                            }
                            min={0}
                            value={field.value}
                            onChange={allowEmptyNumber(field.handleChange)}
                            onBlur={field.handleBlur}
                            error={fieldError(field.errors)}
                            hint={fieldDef.hint}
                            hintId={fieldDef.hint ? `${fieldDef.key}-hint` : undefined}
                          />
                        )}
                      </form.Field>
                    ))}
                  </FieldSet>
                ))}
            </FieldGroup>
          </AccordionContent>
        </AccordionItem>
      )}

      {/* ── Section 5: Dutch assessment (aanslag) ────────────── */}
      <AccordionItem value="assessment">
        <AccordionTrigger>
          <LandmarkIcon
            aria-hidden="true"
            className="inline size-4 shrink-0 align-text-bottom me-2"
          />
          {m.input_section_assessment()}
        </AccordionTrigger>
        <AccordionContent>
          <FieldGroup className="grid grid-cols-12">
            <div className="col-span-12">
              <FieldDescription>{m.input_assessment_intro()}</FieldDescription>
            </div>
            <form.Field name="assessmentIncomeTaxDue">
              {(field) => (
                <form.Subscribe selector={(s) => s.values.assessmentPremiumsDue !== undefined}>
                  {(hasPremiums) => (
                    <div className="col-span-12 table:col-span-6">
                      <CurrencyField
                        id="assessment-income-tax"
                        label={m.input_assessment_income_tax()}
                        min={0}
                        value={field.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                        hint={m.input_assessment_income_tax_hint()}
                        hintId="assessment-income-tax-hint"
                        error={
                          hasPremiums && field.value === undefined
                            ? m.input_assessment_both_required()
                            : undefined
                        }
                      />
                    </div>
                  )}
                </form.Subscribe>
              )}
            </form.Field>

            <form.Field name="assessmentPremiumsDue">
              {(field) => (
                <form.Subscribe selector={(s) => s.values.assessmentIncomeTaxDue !== undefined}>
                  {(hasIncomeTax) => (
                    <div className="col-span-12 table:col-span-6">
                      <CurrencyField
                        id="assessment-premiums"
                        label={m.input_assessment_premiums()}
                        min={0}
                        value={field.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                        hint={m.input_assessment_premiums_hint()}
                        hintId="assessment-premiums-hint"
                        error={
                          hasIncomeTax && field.value === undefined
                            ? m.input_assessment_both_required()
                            : undefined
                        }
                      />
                    </div>
                  )}
                </form.Subscribe>
              )}
            </form.Field>
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>

      {/* ── Section 6: Home and mortgage ─────────────────────── */}
      <AccordionItem value="mortgage">
        <AccordionTrigger>
          <HouseIcon aria-hidden="true" className="inline size-4 shrink-0 align-text-bottom me-2" />
          {m.input_mortgage_title()}
        </AccordionTrigger>
        <AccordionContent>
          <FieldGroup>
            <form.Field name="mortgageEnabled">
              {(field) => (
                <CheckboxField
                  id="mortgage-enabled"
                  label={m.input_mortgage_enabled()}
                  checked={field.value ?? false}
                  onCheckedChange={(checked) => field.handleChange(checked)}
                />
              )}
            </form.Field>
            <form.Subscribe selector={(s) => Boolean(s.values.mortgageEnabled)} when={Boolean}>
              <>
                <form.Field name="mortgageInterest">
                  {(field) => (
                    <CurrencyField
                      id="mortgage-interest"
                      label={m.input_mortgage_interest()}
                      hint={m.input_mortgage_interest_hint()}
                      hintId="mortgage-interest-hint"
                      min={0}
                      value={field.value}
                      onChange={field.handleChange}
                      onBlur={field.handleBlur}
                    />
                  )}
                </form.Field>
                <form.Field name="mortgageHomeValue">
                  {(field) => (
                    <CurrencyField
                      id="mortgage-home-value"
                      label={m.input_mortgage_home_value()}
                      hint={m.input_mortgage_home_hint()}
                      hintId="mortgage-home-value-hint"
                      min={0}
                      value={field.value}
                      onChange={field.handleChange}
                      onBlur={field.handleBlur}
                    />
                  )}
                </form.Field>
                <form.Field name="mortgageOwnershipShare">
                  {(field) => (
                    <NumberField
                      id="mortgage-share"
                      label={m.input_mortgage_share()}
                      hint={m.input_mortgage_share_hint()}
                      hintId="mortgage-share-hint"
                      min={0}
                      max={100}
                      value={field.value ?? 100}
                      onChange={field.handleChange}
                      onBlur={field.handleBlur}
                    />
                  )}
                </form.Field>
                <form.Field name="incomeOutsideNL">
                  {(field) => (
                    <CurrencyField
                      id="mortgage-outside"
                      label={m.input_mortgage_outside()}
                      hint={m.input_mortgage_outside_hint()}
                      hintId="mortgage-outside-hint"
                      min={0}
                      value={field.value}
                      onChange={field.handleChange}
                      onBlur={field.handleBlur}
                    />
                  )}
                </form.Field>
              </>
            </form.Subscribe>
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
