import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Calculator, CheckCircle2, Loader2 } from "lucide-react";
import { API_BASE_URL } from "../services/api";
import { trackEvent } from "../utils/analytics";

/**
 * "Which plan is right for you?" — six quick questions, answered by the
 * HotelOpX API. The price is worked out on the server so the pricing weights
 * never ship to the browser; this shows only the plan and a "from" price.
 * The quote form saves the answers as a lead for the sales team.
 */

type Option = { value: string; label: string };
interface Options {
  rateBands: Option[];
  hotelClasses: Option[];
  locations: Option[];
  modules: Option[];
}
interface Estimate {
  tier: { code: string; name: string };
  fromMonthly: number;
  rangeMonthly: { low: number; high: number };
  fromAnnual: number;
  needsReview: boolean;
  note: string;
}

const CONSENT_WORDING =
  "I agree to HotelOpX processing my details to respond to this enquiry, as described in the Privacy Notice.";

/** Modules a visitor is asked about; the rest are for the sales conversation. */
const ASKED_MODULES = ["POS", "FINANCE", "HR", "EVENTS", "LOYALTY"];

const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

const fallbackOptions: Options = {
  rateBands: [
    { value: "UNDER_30K", label: "Under ₦30,000 a night" },
    { value: "30K_80K", label: "₦30,000 – ₦80,000" },
    { value: "80K_150K", label: "₦80,000 – ₦150,000" },
    { value: "OVER_150K", label: "Over ₦150,000" }
  ],
  hotelClasses: [
    { value: "GUESTHOUSE", label: "Guesthouse / short-let" },
    { value: "BUDGET", label: "Budget (1–2 star)" },
    { value: "MIDSCALE", label: "Mid-scale (3 star)" },
    { value: "UPSCALE", label: "Upscale (4 star)" },
    { value: "LUXURY", label: "Luxury (5 star)" }
  ],
  locations: [
    { value: "LAGOS", label: "Lagos" },
    { value: "ABUJA", label: "Abuja" },
    { value: "PORT_HARCOURT", label: "Port Harcourt" },
    { value: "OTHER_CITY", label: "Other city" },
    { value: "TOWN", label: "Smaller town" }
  ],
  modules: [
    { value: "POS", label: "Restaurant & bar (POS)" },
    { value: "FINANCE", label: "Full finance suite" },
    { value: "HR", label: "HR & payroll" },
    { value: "EVENTS", label: "Banquets & events" },
    { value: "LOYALTY", label: "Loyalty programme" }
  ]
};

const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30";
const labelCls = "block text-sm font-semibold text-slate-800 mb-1.5";

export function PlanCalculator({ onNavigate }: { onNavigate?: (page: string) => void }) {
  const [options, setOptions] = useState<Options>(fallbackOptions);
  const [answers, setAnswers] = useState({
    properties: 1,
    rooms: 30,
    rateBand: "30K_80K",
    hotelClass: "MIDSCALE",
    outlets: 1,
    modules: ["PMS", "POS"] as string[],
    location: "LAGOS"
  });
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [contact, setContact] = useState({ name: "", hotelName: "", phone: "", email: "", city: "" });
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const idempotencyKey = useRef(`calc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    fetch(`${API_BASE_URL}/public/pricing/options`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setOptions({ ...fallbackOptions, ...data }))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE_URL}/public/pricing/estimate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(answers)
        });
        if (!res.ok) throw new Error(String(res.status));
        setEstimate(await res.json());
        setFailed(false);
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [answers]);

  const moduleOptions = useMemo(() => options.modules.filter((m) => ASKED_MODULES.includes(m.value)), [options.modules]);
  const set = <K extends keyof typeof answers>(key: K, value: (typeof answers)[K]) => setAnswers((a) => ({ ...a, [key]: value }));
  const toggleModule = (value: string) =>
    set("modules", answers.modules.includes(value) ? answers.modules.filter((m) => m !== value) : [...answers.modules, value]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) {
      setFormError("Please tick the consent box so we can contact you.");
      return;
    }
    setSending(true);
    setFormError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/public/pricing/lead`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers, ...contact, consentText: CONSENT_WORDING, idempotencyKey: idempotencyKey.current })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || (res.status === 429 ? "Too many requests — please try again later." : "Something went wrong. Please try again."));
      }
      setSent(true);
      trackEvent("demo_request_submitted", { source: "pricing_calculator", plan: estimate?.tier.code });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section id="calculator" className="py-12 md:py-20 bg-white">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 mb-4 px-4 py-1.5 bg-blue-50 text-blue-700 rounded-full text-sm font-medium">
            <Calculator className="w-4 h-4" /> Plan calculator
          </div>
          <h2 className="text-3xl md:text-4xl font-bold text-slate-900">Which plan fits your hotel?</h2>
          <p className="mt-3 text-lg text-slate-600">Answer six quick questions for your plan and a starting price.</p>
        </div>

        <div className="grid lg:grid-cols-5 gap-8">
          <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-slate-50 p-6 md:p-8 space-y-6">
            <div className="grid sm:grid-cols-2 gap-5">
              <div>
                <label className={labelCls} htmlFor="calc-properties">1. How many properties?</label>
                <input id="calc-properties" type="number" min={1} max={200} className={field} value={answers.properties}
                  onChange={(e) => set("properties", Math.min(200, Math.max(1, Number(e.target.value) || 1)))} />
              </div>
              <div>
                <label className={labelCls} htmlFor="calc-rooms">2. Rooms{answers.properties > 1 ? " at your largest" : ""}?</label>
                <input id="calc-rooms" type="number" min={1} max={5000} className={field} value={answers.rooms}
                  onChange={(e) => set("rooms", Math.min(5000, Math.max(1, Number(e.target.value) || 1)))} />
              </div>
              <div>
                <label className={labelCls} htmlFor="calc-rate">3. Average room rate</label>
                <select id="calc-rate" className={field} value={answers.rateBand} onChange={(e) => set("rateBand", e.target.value)}>
                  {options.rateBands.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="calc-class">4. Type of property</label>
                <select id="calc-class" className={field} value={answers.hotelClass} onChange={(e) => set("hotelClass", e.target.value)}>
                  {options.hotelClasses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="calc-outlets">5. Restaurants, bars and other outlets</label>
                <input id="calc-outlets" type="number" min={0} max={200} className={field} value={answers.outlets}
                  onChange={(e) => set("outlets", Math.min(200, Math.max(0, Number(e.target.value) || 0)))} />
              </div>
              <div>
                <label className={labelCls} htmlFor="calc-city">6. Where are you?</label>
                <select id="calc-city" className={field} value={answers.location} onChange={(e) => set("location", e.target.value)}>
                  {options.locations.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
            <div>
              <span className={labelCls}>What do you want to run on HotelOpX? <span className="font-normal text-slate-500">(front office is always included)</span></span>
              <div className="flex flex-wrap gap-2">
                {moduleOptions.map((m) => {
                  const on = answers.modules.includes(m.value);
                  return (
                    <button type="button" key={m.value} onClick={() => toggleModule(m.value)} aria-pressed={on}
                      className={`px-3 py-1.5 rounded-full border text-sm transition ${on ? "bg-blue-600 border-blue-600 text-white" : "bg-white border-slate-300 text-slate-700 hover:border-blue-400"}`}>
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 rounded-2xl bg-gradient-to-br from-slate-900 via-blue-900 to-slate-900 p-6 md:p-8 text-white flex flex-col">
            <p className="text-sm uppercase tracking-widest text-blue-200">Recommended plan</p>
            {failed && !estimate ? (
              <p className="mt-4 text-blue-100">We could not work out a price just now. Book a demo and we will price it with you.</p>
            ) : (
              <>
                <div className="mt-2 flex items-center gap-3">
                  <h3 className="text-4xl font-bold" data-testid="calc-plan">{estimate?.tier.name ?? "…"}</h3>
                  {loading && <Loader2 className="w-5 h-5 animate-spin text-blue-200" />}
                </div>
                {estimate && (
                  <>
                    <p className="mt-4 text-blue-200 text-sm">From</p>
                    <p className="text-4xl md:text-5xl font-extrabold" data-testid="calc-price">
                      {naira(estimate.fromMonthly)}<span className="text-lg font-medium text-blue-200">/month</span>
                    </p>
                    <p className="mt-2 text-blue-100 text-sm">
                      Typically {naira(estimate.rangeMonthly.low)} – {naira(estimate.rangeMonthly.high)} a month, or from {naira(estimate.fromAnnual)} a year paid annually (2 months free).
                    </p>
                    <p className="mt-4 text-sm text-blue-100/90">{estimate.note}</p>
                  </>
                )}
              </>
            )}
            <div className="mt-auto pt-6">
              {!showForm && !sent && (
                <button type="button" onClick={() => setShowForm(true)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-white text-blue-900 font-semibold px-5 py-3 hover:bg-blue-50 transition">
                  Get your exact quote / Book a demo <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {(showForm || sent) && (
          <div className="mt-8 rounded-2xl border border-slate-200 p-6 md:p-8 bg-white shadow-sm">
            {sent ? (
              <div className="flex items-start gap-3 text-slate-800">
                <CheckCircle2 className="w-6 h-6 text-green-600 shrink-0" />
                <div>
                  <p className="font-semibold text-lg">Thank you — we have your details.</p>
                  <p className="text-slate-600">A member of our team will call you with your exact quote and to arrange a demo. We have emailed you a copy.</p>
                </div>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <h3 className="text-xl font-bold text-slate-900">Get your exact quote</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  {([
                    ["name", "Your name", "text", "name"],
                    ["hotelName", "Hotel name", "text", "organization"],
                    ["phone", "Phone", "tel", "tel"],
                    ["email", "Email", "email", "email"],
                    ["city", "City", "text", "address-level2"]
                  ] as const).map(([key, label, type, auto]) => (
                    <div key={key}>
                      <label className={labelCls} htmlFor={`lead-${key}`}>{label}</label>
                      <input id={`lead-${key}`} type={type} autoComplete={auto} required={key !== "city"} className={field}
                        value={contact[key]} onChange={(e) => setContact({ ...contact, [key]: e.target.value })} />
                    </div>
                  ))}
                </div>
                <label className="flex items-start gap-3 cursor-pointer rounded-lg bg-slate-50 border border-slate-200 p-4">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                  <span className="text-sm text-slate-700">
                    {CONSENT_WORDING.replace(" as described in the Privacy Notice.", "")} as described in the{" "}
                    <a href="/privacy" onClick={(e) => { e.preventDefault(); onNavigate?.("privacy"); }} className="text-blue-600 underline">Privacy Notice</a>.
                  </span>
                </label>
                {formError && <p className="text-sm text-red-600">{formError}</p>}
                <button type="submit" disabled={sending}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 text-white font-semibold px-6 py-3 hover:bg-blue-700 disabled:opacity-60">
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Send my details
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
