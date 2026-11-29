// Pure booking rules: no database here, so the route and the tests share them.
//
// Dates are handled as calendar days ("2026-12-01"), stored as UTC midnight.
// A "night" is the date you sleep there, so a stay from Dec 1 to Dec 3 has
// two nights: Dec 1 and Dec 2. The check-out day is not a night.

const APP_TIME_ZONE = "Asia/Kolkata"; // "today" is decided in India time
const MAX_NIGHTS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// "2026-12-01" -> Date at 2026-12-01T00:00:00Z, or null if not a real date.
function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  // Rejects dates like 2026-02-30, which JavaScript would roll into March.
  return formatDay(date) === value ? date : null;
}

// Date -> "2026-12-01"
function formatDay(date) {
  return date.toISOString().slice(0, 10);
}

// Today's date in India, as UTC midnight. Comparing days, not times.
function todayUTC(now = new Date()) {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parseDay(ymd);
}

// Date stored as UTC midnight -> "3 Dec 2026", the same on any server clock.
function showDay(date) {
  return date.toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}

// Where a stay is relative to today: "upcoming", "in-progress" or "completed".
function stayStage(checkIn, checkOut, today = todayUTC()) {
  if (checkOut <= today) return "completed";
  if (checkIn <= today) return "in-progress";
  return "upcoming";
}

// Same as stayStage, but a cancelled booking is always "cancelled".
function bookingStage(booking, today = todayUTC()) {
  if (booking.status === "cancelled") return "cancelled";
  return stayStage(booking.checkIn, booking.checkOut, today);
}

// Order for lists: current and upcoming first, then completed, then cancelled.
const STAGE_ORDER = { "in-progress": 0, "upcoming": 1, "completed": 2, "cancelled": 3 };

function addDays(date, n) {
  return new Date(date.getTime() + n * DAY_MS);
}

// Every night from check-in up to (not including) check-out.
function nightsBetween(checkIn, checkOut) {
  const nights = [];
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) nights.push(d);
  return nights;
}

// Checks the form values. Returns { error } or the cleaned-up booking values.
function validateBooking({ checkIn, checkOut, guests }, { maxGuests = 10, today = todayUTC() } = {}) {
  const inDate = parseDay(checkIn);
  const outDate = parseDay(checkOut);
  if (!inDate || !outDate) return { error: "Please choose valid check-in and check-out dates." };
  if (inDate < today) return { error: "Check-in date cannot be in the past." };
  if (outDate <= inDate) return { error: "Check-out must be after check-in." };

  const nights = nightsBetween(inDate, outDate);
  if (nights.length > MAX_NIGHTS) return { error: `You can book at most ${MAX_NIGHTS} nights at a time.` };

  const guestCount = Number(guests);
  if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > maxGuests) {
    return { error: `Guests must be a whole number from 1 to ${maxGuests}.` };
  }

  return { checkIn: inDate, checkOut: outDate, nights, guests: guestCount };
}

module.exports = {
  APP_TIME_ZONE,
  MAX_NIGHTS,
  parseDay,
  formatDay,
  todayUTC,
  showDay,
  stayStage,
  bookingStage,
  STAGE_ORDER,
  addDays,
  nightsBetween,
  validateBooking,
};
