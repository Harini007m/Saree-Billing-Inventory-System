import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import LowStockBell from "../components/LowStockBell";
import { apiFetch } from "../api/client";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ lang: "en" }),
}));

const { inventoryResponse } = vi.hoisted(() => ({
  inventoryResponse: {
    inventory: [
      {
        id: 1,
        category_name: "Saree",
        material_name: "Silk",
        quantity: 2,
        unit: "piece",
        low_stock_threshold: 5,
        is_low_stock: true,
      },
      {
        id: 2,
        category_name: "Fabric",
        material_name: "Cotton",
        quantity: 1.5,
        unit: "metre",
        low_stock_threshold: 4,
        is_low_stock: true,
      },
      {
        id: 3,
        category_name: "Saree",
        material_name: "Cotton",
        quantity: 12,
        unit: "piece",
        low_stock_threshold: 5,
        is_low_stock: false,
      },
    ],
  },
}));

vi.mock("../api/client", () => ({
  apiFetch: vi.fn(() => Promise.resolve(inventoryResponse)),
}));

function renderBell() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LowStockBell />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("LowStockBell", () => {
  it("shows a badge and lists only the low stock items", async () => {
    const user = userEvent.setup();
    renderBell();

    const button = await screen.findByRole("button", {
      name: /low stock alerts \(2\)/i,
    });
    expect(within(button).getByText("2")).toBeInTheDocument();

    await user.click(button);

    const dialog = screen.getByRole("dialog", { name: /low stock alerts/i });
    expect(within(dialog).getByText("Saree — Silk")).toBeInTheDocument();
    expect(within(dialog).getByText("Fabric — Cotton")).toBeInTheDocument();
    expect(within(dialog).queryByText("Saree — Cotton")).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Warn below 5 piece/)).toBeInTheDocument();
  });

  it("shows a healthy message when nothing is low", async () => {
    const user = userEvent.setup();
    apiFetch.mockResolvedValueOnce({
      inventory: [
        {
          id: 1,
          category_name: "Saree",
          material_name: "Silk",
          quantity: 20,
          unit: "piece",
          low_stock_threshold: 5,
          is_low_stock: false,
        },
      ],
    });
    renderBell();

    const button = await screen.findByRole("button", {
      name: /^low stock alerts$/i,
    });
    expect(within(button).queryByText(/\d/)).not.toBeInTheDocument();

    await user.click(button);

    expect(
      screen.getAllByText("All stock levels look healthy.").length
    ).toBeGreaterThan(0);
  });
});
