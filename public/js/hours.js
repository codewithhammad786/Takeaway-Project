// Single source of truth (frontend side) for Bun 'n Dough's ordering hours — shared by the navbar's
// live status badge and the checkout page's order-type gating, so the two can never disagree.
//
// Always reads the UK wall-clock time via Intl (not the device's own clock/timezone) so it stays
// correct even for a customer whose phone is set to a different timezone.
//
//   Opens 12:00 every day. Pickup only until 19:00; Pickup and Delivery from 19:00 until closing.
//   Closing time depends on the branch the customer picked: Birmingham 08:00, Stoke-on-Trent 05:00.
//   (server/utils/businessHours.js holds the matching copy that actually enforces this.)

function getUkMinutesSinceMidnight() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour').value);
  const minute = Number(parts.find((p) => p.type === 'minute').value);
  return hour * 60 + minute;
}

const CLOSING_HOUR = { Birmingham: 8, 'Stoke-on-Trent': 5 };

// The branch this visitor chose on the branch page (saved in their browser), if any.
function getSelectedBranch() {
  if (typeof getGuestDetails === 'function') {
    const details = getGuestDetails();
    return (details && details.branch) || null;
  }
  try {
    const saved = JSON.parse(localStorage.getItem('bunndough_guest_details') || 'null');
    return (saved && saved.branch) || null;
  } catch (e) {
    return null;
  }
}

function closingHourFor(branch) {
  return CLOSING_HOUR[branch] || 8;
}

// "8am" / "5am" — for customer-facing messages.
function closingLabelFor(branch = getSelectedBranch()) {
  return `${closingHourFor(branch)}am`;
}

function isShopOpen(branch = getSelectedBranch()) {
  const t = getUkMinutesSinceMidnight();
  return t >= 12 * 60 || t < closingHourFor(branch) * 60;
}

function isDeliveryAvailable(branch = getSelectedBranch()) {
  const t = getUkMinutesSinceMidnight();
  return t >= 19 * 60 || t < closingHourFor(branch) * 60;
}
