import { SHOP } from "../config/shop";

const SIZES = {
  sm: "w-9 h-9 rounded-xl text-lg",
  md: "w-11 h-11 rounded-2xl text-xl",
  lg: "w-16 h-16 rounded-2xl text-3xl",
};

export default function BrandMark({ size = "md", className = "" }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center bg-gradient-to-br from-primary via-primary to-primary-dark font-display font-bold text-white ring-1 ring-accent/50 shadow-sm ${SIZES[size] || SIZES.md} ${className}`}
    >
      {SHOP.monogram}
    </span>
  );
}
