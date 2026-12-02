import { isIsoDate, todayInColombo } from "@/lib/format";
import type { Currency, CustomerInput, PackageRecord } from "@/lib/types";

const PLACEHOLDERS = new Set([
  "na",
  "n/a",
  "none",
  "null",
  "nil",
  "tbd",
  "tbc",
  "unknown",
  "test",
  "xxx",
  "000",
  "0000",
  "-",
  "--",
  ".",
]);

const SUBSCRIPTION_ALIASES: Record<string, string> = {
  monthly: "monthly",
  month: "monthly",
  "1 month": "monthly",
  yearly: "yearly",
  annual: "yearly",
  annually: "yearly",
  year: "yearly",
  "1 year": "yearly",
  "2 years": "2years",
  "2 year": "2years",
  "2years": "2years",
  "two years": "2years",
  "3 years": "3years",
  "3 year": "3years",
  "3years": "3years",
  "three years": "3years",
};

export function resolveSubscription(raw: string, packages: PackageRecord[]): string | null {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) return null;
  if (SUBSCRIPTION_ALIASES[key]) return SUBSCRIPTION_ALIASES[key];
  const match = packages.find(
    (pkg) =>
      pkg.code.toLowerCase() === key ||
      pkg.name.toLowerCase() === key ||
      pkg.durationLabel.toLowerCase() === key,
  );
  return match?.code ?? null;
}

export function parseAmountToCents(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) return null;
    const cents = Math.round(value * 100);
    if (Math.abs(value * 100 - cents) > 0.001) return null;
    return cents;
  }
  const text = String(value ?? "")
    .trim()
    .replace(/,/g, "")
    .replace(/^(lkr|usd|rs\.?)\s*/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100_000_000) return null;
  return cents;
}

export function cleanLine(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function parsePaymentDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return calendarDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 20000 && value < 80000) {
    const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
    return calendarDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
  }
  const text = cleanLine(value, 40);
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) return calendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
  match = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(text);
  if (match) return calendarDate(Number(match[3]), Number(match[2]), Number(match[1]));
  return null;
}

function calendarDate(year: number, month: number, day: number): string | null {
  if (year < 2015 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (iso > todayInColombo()) return null;
  return iso;
}

function isPlaceholder(value: string): boolean {
  return PLACEHOLDERS.has(value.trim().toLowerCase());
}

export function validateCustomer(input: Record<string, unknown>, packages: PackageRecord[]): {
  errors: string[];
  value: CustomerInput | null;
} {
  const errors: string[] = [];
  const customerId = cleanLine(input.customerId, 40);
  const fullName = cleanLine(input.fullName, 120);
  const mobile = cleanLine(input.mobile, 24);
  const email = cleanLine(input.email, 120);
  const subscriptionRaw = cleanLine(input.subscriptionCode ?? input.subscription, 80);
  const paymentDate = parsePaymentDate(input.paymentDate);
  const amountCents = parseAmountToCents(input.amount ?? input.amountCents);
  const currency = cleanLine(input.currency, 8).toUpperCase();
  const paymentMethod = cleanLine(input.paymentMethod, 40);
  const paymentReference = cleanLine(input.paymentReference, 64);

  if (!/^[A-Za-z0-9][A-Za-z0-9\-_/.]{0,39}$/.test(customerId)) {
    errors.push("Customer ID is missing or uses unsupported characters.");
  }
  if (fullName.length < 2) errors.push("Customer full name is missing.");
  const mobileDigits = mobile.replace(/\D/g, "");
  if (mobileDigits.length < 8 || mobileDigits.length > 15 || !/^[+0-9][0-9\s\-()]+$/.test(mobile)) {
    errors.push("Mobile number is missing or not a usable phone number.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email address is missing or invalid.");
  const subscriptionCode = resolveSubscription(subscriptionRaw, packages);
  if (!subscriptionCode) {
    errors.push("Subscription type must be Monthly, Yearly, 2 Years or 3 Years.");
  }
  if (!paymentDate || !isIsoDate(paymentDate)) {
    errors.push("Actual payment date is missing, not a real date, or is in the future. Use YYYY-MM-DD or DD/MM/YYYY.");
  }
  if (amountCents == null) {
    errors.push("Actual amount paid is missing or not a positive amount with at most two decimal places.");
  }
  if (currency !== "LKR" && currency !== "USD") {
    errors.push("Currency must be LKR or USD. The package currency is not used automatically.");
  }
  if (paymentMethod.length < 2 || isPlaceholder(paymentMethod)) errors.push("Payment method is missing.");
  if (paymentReference.length < 2 || isPlaceholder(paymentReference)) {
    errors.push("Payment reference is missing. Enter the receipt or transaction reference from the payment record.");
  }

  if (errors.length || !subscriptionCode || !paymentDate || amountCents == null) {
    return { errors, value: null };
  }

  return {
    errors: [],
    value: {
      customerId,
      fullName,
      mobile,
      email,
      subscriptionCode,
      paymentDate,
      amountCents,
      currency: currency as Currency,
      paymentMethod,
      paymentReference,
    },
  };
}
