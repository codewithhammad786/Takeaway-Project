// Server-side source of truth for ordering hours — mirrors public/js/hours.js, but this is the copy
// that actually matters, since a direct API request could skip the frontend checks entirely.
//
//   Opens 12:00 every day. Pickup only until 19:00; Pickup and Delivery from 19:00 until closing.
//   Closing time depends on the branch: Birmingham 08:00, Stoke-on-Trent 05:00. Between closing and
//   12:00 there are no orders of any kind.
//
// Always computed from the UK wall-clock time via Intl, not the server's own timezone — Railway (and
// most hosts) run their containers in UTC regardless of where the business actually is.

function getUkDateTimeParts(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

function getUkMinutesSinceMidnight() {
  const { hour, minute } = getUkDateTimeParts(new Date());
  return hour * 60 + minute;
}

const CLOSING_HOUR = { Birmingham: 8, 'Stoke-on-Trent': 5 };
const DEFAULT_CLOSING_HOUR = 8;

function closingHourFor(branch) {
  return CLOSING_HOUR[branch] || DEFAULT_CLOSING_HOUR;
}

// "8am" / "5am" — for customer-facing messages.
function closingLabelFor(branch) {
  return `${closingHourFor(branch)}am`;
}

function isShopOpen(branch) {
  const t = getUkMinutesSinceMidnight();
  return t >= 12 * 60 || t < closingHourFor(branch) * 60;
}

function isDeliveryAvailable(branch) {
  const t = getUkMinutesSinceMidnight();
  return t >= 19 * 60 || t < closingHourFor(branch) * 60;
}

// Groups orders into "business days" that start at 12:00 UK time (same boundary as isShopOpen) —
// used to number receipts 1, 2, 3... per shift instead of showing the long unique order ID. An order
// placed at 2am counts toward the business day that started at 12pm the previous calendar day.
function getBusinessDayKey(date = new Date()) {
  const { year, month, day, hour, minute } = getUkDateTimeParts(date);
  const businessDate = new Date(Date.UTC(year, month - 1, day));
  if (hour * 60 + minute < 12 * 60) {
    businessDate.setUTCDate(businessDate.getUTCDate() - 1);
  }
  return businessDate.toISOString().slice(0, 10);
}

module.exports = { isShopOpen, isDeliveryAvailable, closingLabelFor, getBusinessDayKey };
