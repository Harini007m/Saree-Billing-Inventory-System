import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import InvoicePage from "../pages/InvoicePage";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, name: "Owner", role: "owner" }, lang: "en" }),
}));

vi.mock("../api/client", () => ({
  apiFetch: vi.fn(() =>
    Promise.resolve({
      shop: {
        shop_name: "Sri Lakshmi Saree House",
        address: "12 Big Bazaar Street",
        phone: "9876543210",
        gstin: "",
        invoice_footer: "Thank you!",
      },
      sale: {
        id: 1,
        bill_no: "SB-000001",
        created_at: "2026-11-26T10:00:00Z",
        customer_name: "Meenakshi",
        customer_phone: "9876501234",
        subtotal_paise: 390000,
        discount_type: "flat",
        discount_value: 100,
        discount_paise: 10000,
        gst_enabled: true,
        gst_rate_bps: 500,
        gst_inclusive: false,
        gst_paise: 19000,
        total_paise: 399000,
        status: "saved",
        items: [
          {
            id: 1,
            category_name: "Saree",
            material_name: "Silk",
            option_names: "Party wear",
            quantity: 1,
            unit: "piece",
            amount_paise: 370000,
          },
          {
            id: 2,
            category_name: "Fabric",
            material_name: "Cotton",
            option_names: "",
            quantity: 2,
            unit: "metre",
            amount_paise: 20000,
          },
        ],
      },
    })
  ),
}));

describe("InvoicePage", () => {
  it("renders invoice snapshot and toggles between A4 and 80 mm thermal layout", async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/bills/1"]}>
          <Routes>
            <Route path="/bills/:id" element={<InvoicePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText("SB-000001")).toBeInTheDocument();
    expect(screen.getByText(/Sri Lakshmi Saree House/i)).toBeInTheDocument();
    expect(screen.getByText(/3,990/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /80 mm Roll/i }));
    expect(document.querySelector(".invoice-thermal")).not.toBeNull();
  });
});
