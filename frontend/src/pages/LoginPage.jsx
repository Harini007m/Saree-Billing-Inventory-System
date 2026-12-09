import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, LockKeyhole, MapPin, ShieldCheck, UserRound } from "lucide-react";
import BrandMark from "../components/BrandMark";
import { SHOP, BRAND } from "../config/shop";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(username, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message || "Invalid username or password");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-bg">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-primary/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-accent/15 blur-3xl"
      />

      <div className="relative z-10 flex min-h-screen items-center justify-center p-4 md:p-8">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-[#E8DFD5] bg-white shadow-xl lg:grid-cols-[1.05fr_1fr]">
          {/* Brand panel (desktop) */}
          <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-primary via-primary to-primary-dark p-10 text-white lg:flex">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border border-white/10"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 -left-16 h-80 w-80 rounded-full border border-accent/20"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 1px, transparent 14px)",
              }}
            />

            <div className="relative">
              <div className="flex items-center gap-3">
                <BrandMark size="md" className="ring-accent/70" />
                <div className="text-[11px] uppercase tracking-[0.22em] text-white/65">
                  {BRAND.tagline}
                </div>
              </div>

              <h1 className="mt-12 font-display text-4xl xl:text-5xl font-semibold leading-tight">
                {SHOP.name}
              </h1>
              <p className="mt-2 text-lg text-white/75">{SHOP.tagline}</p>

              <div className="mt-8 flex items-start gap-2.5 text-sm text-white/80">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <span>
                  {SHOP.addressLines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </span>
              </div>

              <div className="mt-8 flex flex-wrap gap-2">
                {BRAND.highlights.map((item) => (
                  <span
                    key={item}
                    className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white/85"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="relative flex items-center gap-2 text-xs text-white/55">
              <ShieldCheck className="h-4 w-4 text-accent" />
              Secure sign-in for shop owner and staff
            </div>
          </section>

          {/* Sign-in panel */}
          <section className="p-6 sm:p-10">
            <div className="mb-8 lg:hidden">
              <div className="flex items-center gap-3">
                <BrandMark size="md" />
                <div>
                  <div className="font-display text-xl font-semibold leading-tight text-primary">
                    {SHOP.name}
                  </div>
                  <div className="text-[10px] uppercase tracking-[0.16em] text-ink/45">
                    {BRAND.tagline}
                  </div>
                </div>
              </div>
              <p className="mt-3 flex items-start gap-1.5 text-xs text-ink/50">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                {SHOP.address}
              </p>
            </div>

            <div>
              <h2 className="font-display text-3xl font-semibold text-ink">Welcome back</h2>
              <p className="mt-1 text-sm text-ink/60">Sign in to start billing at {SHOP.shortName}.</p>
            </div>

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              <div>
                <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-ink/80">
                  Username
                </label>
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <input
                    id="username"
                    type="text"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl border border-[#D8CEC4] bg-white py-3 pl-10 pr-4 min-h-[48px] text-ink placeholder:text-ink/35 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    placeholder="Enter your username"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-ink/80">
                  Password
                </label>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#D8CEC4] bg-white py-3 pl-10 pr-12 min-h-[48px] text-ink placeholder:text-ink/35 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-ink/45 hover:bg-[#F6F0E9] hover:text-ink/70"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-danger">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 min-h-[50px] font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
              >
                {submitting ? "Signing in..." : "Sign in"}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-6 border-t border-[#F0E8DF] pt-4 text-center text-xs text-ink/50">
              Owner and staff use the shop account provided by the owner.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
