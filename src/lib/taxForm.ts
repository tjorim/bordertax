import { formOptions, type ReactForm } from "@tanstack/react-form";
import { DEFAULT_INPUTS } from "@/tax/defaults";

export const taxFormOptions = formOptions({ defaultValues: DEFAULT_INPUTS });
export type TaxFormApi = ReactForm<typeof taxFormOptions>;
