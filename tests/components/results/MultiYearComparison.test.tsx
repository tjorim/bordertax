import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import MultiYearComparison from "@/components/results/MultiYearComparison";
import { mockTaxResult } from "../../test-utils/mockData";
import { calculate } from "@/tax";

const rows = [2024, 2025].map((year) => ({
  year: year as 2024 | 2025,
  result: calculate({ ...mockTaxResult.inputs, year: year as 2024 | 2025 }),
}));

describe("MultiYearComparison", () => {
  it("renders a row for each year", () => {
    render(<MultiYearComparison rows={rows} activeYear={2025} />);
    expect(screen.getAllByText("2024 (aanslagjaar 2025)").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2025 (aanslagjaar 2026)").length).toBeGreaterThan(0);
  });

  it("marks the active year with a badge", () => {
    render(<MultiYearComparison rows={rows} activeYear={2025} />);
    // Year appears in both the chart label and the table cell; find the table cell specifically
    const activeYearCell = screen
      .getAllByText("2025 (aanslagjaar 2026)")
      .map((el) => el.closest("td"))
      .find((el) => el !== null);
    const activeRow = activeYearCell?.closest("tr");
    expect(activeRow).toHaveAttribute("data-state", "selected");
  });

  it("renders table with column headers", () => {
    render(<MultiYearComparison rows={rows} activeYear={2025} />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    const headers = screen.getAllByRole("columnheader");
    expect(headers.length).toBeGreaterThan(3);
  });

  it("sorts table rows by year", async () => {
    const user = userEvent.setup();
    render(<MultiYearComparison rows={rows} activeYear={2025} />);

    await user.click(screen.getByRole("button", { name: /year/i }));

    const bodyRows = screen.getByRole("table").querySelectorAll("tbody tr");
    expect(bodyRows[0]).toHaveTextContent("2025");
    expect(bodyRows[1]).toHaveTextContent("2024");
  });
});
