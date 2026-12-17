"""Prometheus HTTP and business metrics definitions for the Saree Billing API."""

from prometheus_client import Counter, Histogram

HTTP_REQUEST_COUNT = Counter(
    "http_requests_total",
    "Total HTTP requests",
    ["method", "endpoint", "status"],
)

HTTP_REQUEST_LATENCY = Histogram(
    "http_request_duration_seconds",
    "HTTP request latency in seconds",
    ["method", "endpoint"],
)

BILLS_CREATED_TOTAL = Counter(
    "bills_created_total",
    "Total bills saved",
)

BILLS_VOIDED_TOTAL = Counter(
    "bills_voided_total",
    "Total bills voided",
)

EXCHANGES_CREATED_TOTAL = Counter(
    "exchanges_created_total",
    "Total partial returns / exchanges processed",
)

REVENUE_PAISE_TOTAL = Counter(
    "revenue_paise_total",
    "Cumulative billed revenue in paise",
)

DISCOUNT_PAISE_TOTAL = Counter(
    "discount_paise_total",
    "Cumulative bill discounts in paise",
)

GST_PAISE_TOTAL = Counter(
    "gst_paise_total",
    "Cumulative GST collected in paise",
)

BILLING_ERRORS_TOTAL = Counter(
    "billing_errors_total",
    "Total billing failures during save/stock deduction",
)

STOCK_DEDUCTIONS_TOTAL = Counter(
    "stock_deductions_total",
    "Stock deductions count by material",
    ["material"],
)
