import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import NewSalePage from "../pages/NewSalePage";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, name: "Owner", role: "owner" }, lang: "en" }),
}));

vi.mock("../api/client", () => ({
  apiFetch: vi.fn((path) => {
    if (path === "/catalog") {
      return Promise.resolve({
        categories: [
          { id: 1, name: "Saree", kind: "saree", default_unit: "piece" },
          { id: 2, name: "Fabric", kind: "fabric", default_unit: "metre" },
        ],
        materials: [
          { id: 10, category_id: 1, name: "Cotton", default_price_paise: 85000, default_rate_per_metre_paise: 0, track_stock: true },
          { id: 11, category_id: 1, name: "Silk", default_price_paise: 450000, default_rate_per_metre_paise: 0, track_stock: true },
          { id: 20, category_id: 2, name: "Cotton", default_price_paise: 0, default_rate_per_metre_paise: 12000, track_stock: true },
        ],
        options: [{ id: 100, category_id: 1, name: "Party wear" }],
        shop_settings: {
          gst_enabled: false,
          default_gst_rate_bps: 500,
          gst_inclusive: false,
        },
      });
    }
    if (path === "/inventory") {
      return Promise.resolve({ inventory: [] });
    }
    return Promise.resolve({});
  }),
}));

describe("NewSalePage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("allows selecting material, overriding amount, adding item, and computing bill total", async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <NewSalePage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const silkChip = await screen.findByRole("button", { name: "Silk" });
    await user.click(silkChip);

    const amountInput = screen.getByLabelText(/Selling amount/i);
    await waitFor(() => expect(amountInput.value).toBe("4500"));

    await user.clear(amountInput);
    await user.type(amountInput, "4200");

    await user.click(screen.getByRole("button", { name: /Confirm item/i }));

    expect(screen.getByText(/Added items \(1\)/i)).toBeInTheDocument();
    expect(screen.getAllByText(/4,200/).length).toBeGreaterThan(0);
  });
});
