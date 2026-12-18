// Sales report maths for the admin "Sales Reports" page. Everything is calculated in UK time
// (Europe/London) so "today", "this month" and each day's bar line up with the shop's real days, even
// across the clocks changing. Revenue is the amount customers actually paid (total) on paid orders —
// the same figure the dashboard already uses.

const TZ = 'Europe/London';
const DAY_MS = 24 * 60 * 60 * 1000;

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function londonParts(date) {
  const out = {};
  for (const p of partsFormat.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

// How far London's clock is ahead of UTC at this moment (0 in winter, 1 hour in summer).
function londonOffsetMs(date) {
  const p = londonParts(date);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(date.getTime() / 1000) * 1000;
}

// The real moment London's clock hits 00:00 on this date. Days or months that overflow (day 0,
// month 12, ...) roll over normally, which is what lets callers write "month - 2".
function londonStartOfDay(year, monthIndex, day) {
  const guess = Date.UTC(year, monthIndex, day);
  const first = guess - londonOffsetMs(new Date(guess));
  return new Date(guess - londonOffsetMs(new Date(first)));
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function dayKey(date) {
  const p = londonParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

function monthKey(date) {
  const p = londonParts(date);
  return `${p.year}-${pad(p.month)}`;
}

function mondayKey(date) {
  const p = londonParts(date);
  const asUtc = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const sinceMonday = (asUtc.getUTCDay() + 6) % 7;
  asUtc.setUTCDate(asUtc.getUTCDate() - sinceMonday);
  return `${asUtc.getUTCFullYear()}-${pad(asUtc.getUTCMonth() + 1)}-${pad(asUtc.getUTCDate())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function labelForKey(key, granularity) {
  if (granularity === 'month') {
    const [y, m] = key.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  }
  const [y, m, d] = key.split('-').map(Number);
  if (granularity === 'week') return `w/c ${d} ${MONTHS[m - 1]}`;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${d} ${MONTHS[m - 1]}`;
}

// "N months ago" keeping the same day of the month, clamped for short months (31 Mar - 1 month =
// 28/29 Feb, not 3 Mar).
function monthsAgoStart(today, months) {
  const target = new Date(Date.UTC(today.year, today.month - 1 - months, 1));
  const daysInMonth = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return londonStartOfDay(target.getUTCFullYear(), target.getUTCMonth(), Math.min(today.day, daysInMonth));
}

const PERIODS = [
  'today',
  'yesterday',
  'last_7_days',
  'last_30_days',
  'this_month',
  'last_month',
  'last_2_months',
  'last_3_months',
  'last_6_months',
  'last_12_months',
  'this_year',
  'last_year',
  'all_time',
  'custom',
];

class ReportRangeError extends Error {}

function parseDateInput(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return { y, mo, d };
}

// Returns { period, label, start, end } with start inclusive, end exclusive (start is null for all
// time). Rolling periods end "now"; calendar ones end at the next boundary or now.
function resolveRange(period, now = new Date(), custom = {}) {
  const today = londonParts(now);
  const todayStart = londonStartOfDay(today.year, today.month - 1, today.day);
  const y = today.year;
  const m0 = today.month - 1;
  const d = today.day;

  switch (period) {
    case 'today':
      return { period, label: 'Today', start: todayStart, end: now };
    case 'yesterday':
      return { period, label: 'Yesterday', start: londonStartOfDay(y, m0, d - 1), end: todayStart };
    case 'last_7_days':
      return { period, label: 'Last 7 days', start: londonStartOfDay(y, m0, d - 6), end: now };
    case 'last_30_days':
      return { period, label: 'Last 30 days', start: londonStartOfDay(y, m0, d - 29), end: now };
    case 'this_month':
      return { period, label: 'This month', start: londonStartOfDay(y, m0, 1), end: now };
    case 'last_month':
      return { period, label: 'Last month', start: londonStartOfDay(y, m0 - 1, 1), end: londonStartOfDay(y, m0, 1) };
    case 'last_2_months':
      return { period, label: 'Last 2 months', start: monthsAgoStart(today, 2), end: now };
    case 'last_3_months':
      return { period, label: 'Last 3 months', start: monthsAgoStart(today, 3), end: now };
    case 'last_6_months':
      return { period, label: 'Last 6 months', start: monthsAgoStart(today, 6), end: now };
    case 'last_12_months':
      return { period, label: 'Last 12 months (1 year)', start: monthsAgoStart(today, 12), end: now };
    case 'this_year':
      return { period, label: 'This year', start: londonStartOfDay(y, 0, 1), end: now };
    case 'last_year':
      return { period, label: 'Last year', start: londonStartOfDay(y - 1, 0, 1), end: londonStartOfDay(y, 0, 1) };
    case 'all_time':
      return { period, label: 'All time', start: null, end: now };
    case 'custom': {
      const from = parseDateInput(custom.from);
      const to = parseDateInput(custom.to);
      if (!from || !to) throw new ReportRangeError('Choose both a start and an end date.');
      const start = londonStartOfDay(from.y, from.mo - 1, from.d);
      const end = londonStartOfDay(to.y, to.mo - 1, to.d + 1);
      if (end <= start) throw new ReportRangeError('The end date must be on or after the start date.');
      if (end - start > 5 * 366 * DAY_MS) throw new ReportRangeError('Please choose a range of 5 years or less.');
      return { period, label: `${custom.from} to ${custom.to}`, start, end };
    }
    default:
      throw new ReportRangeError('Unknown period.');
  }
}

// The stretch of the same length immediately before this one, for the "vs previous period" figure.
function previousRange(range) {
  if (!range.start) return null;
  const length = range.end - range.start;
  return { start: new Date(range.start.getTime() - length), end: range.start };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function chooseGranularity(start, end) {
  const days = (end - start) / DAY_MS;
  if (days <= 62) return 'day';
  if (days <= 210) return 'week';
  return 'month';
}

// Every bucket key from start to end, including ones with no sales (they show as empty bars).
function bucketKeys(start, end, granularity) {
  const keys = [];
  const last = dayKey(new Date(end.getTime() - 1));
  if (granularity === 'month') {
    const s = londonParts(start);
    let y = s.year;
    let m = s.month;
    const lastKey = monthKey(new Date(end.getTime() - 1));
    for (;;) {
      const key = `${y}-${pad(m)}`;
      keys.push(key);
      if (key >= lastKey) break;
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    return keys;
  }
  const s = londonParts(start);
  let cursor = londonStartOfDay(s.year, s.month - 1, s.day);
  let dayOffset = 0;
  const seen = new Set();
  for (;;) {
    const key = granularity === 'week' ? mondayKey(cursor) : dayKey(cursor);
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
    if (dayKey(cursor) >= last) break;
    dayOffset += 1;
    cursor = londonStartOfDay(s.year, s.month - 1, s.day + dayOffset);
    if (dayOffset > 2000) break;
  }
  return keys;
}

function totalsOf(orders) {
  let revenue = 0;
  let discount = 0;
  let deliveryFees = 0;
  let itemsSold = 0;
  for (const o of orders) {
    revenue += o.total || 0;
    discount += o.discount || 0;
    deliveryFees += o.deliveryFee || 0;
    for (const item of o.items || []) itemsSold += item.quantity || 0;
  }
  return {
    revenue: round2(revenue),
    orders: orders.length,
    averageOrder: orders.length ? round2(revenue / orders.length) : 0,
    discount: round2(discount),
    deliveryFees: round2(deliveryFees),
    itemsSold,
  };
}

function percentChange(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function buildReport(orders, range, previousOrders) {
  const effectiveStart =
    range.start || (orders.length ? new Date(Math.min(...orders.map((o) => new Date(o.createdAt).getTime()))) : range.end);
  const granularity = chooseGranularity(effectiveStart, range.end);
  const keyOf = granularity === 'month' ? monthKey : granularity === 'week' ? mondayKey : dayKey;

  const buckets = new Map(bucketKeys(effectiveStart, range.end, granularity).map((k) => [k, { revenue: 0, orders: 0 }]));
  const byType = { Delivery: { orders: 0, revenue: 0 }, Pickup: { orders: 0, revenue: 0 } };
  const byBranch = {};
  const itemTotals = new Map();

  for (const o of orders) {
    const bucket = buckets.get(keyOf(new Date(o.createdAt)));
    if (bucket) {
      bucket.revenue += o.total || 0;
      bucket.orders += 1;
    }
    const type = byType[o.orderType] || (byType[o.orderType] = { orders: 0, revenue: 0 });
    type.orders += 1;
    type.revenue += o.total || 0;

    const branch = byBranch[o.branch] || (byBranch[o.branch] = { orders: 0, revenue: 0 });
    branch.orders += 1;
    branch.revenue += o.total || 0;

    for (const item of o.items || []) {
      const t = itemTotals.get(item.name) || { quantity: 0, revenue: 0 };
      t.quantity += item.quantity || 0;
      t.revenue += (item.price || 0) * (item.quantity || 0);
      itemTotals.set(item.name, t);
    }
  }

  const totals = totalsOf(orders);
  const prevTotals = previousOrders ? totalsOf(previousOrders) : null;

  return {
    period: range.period,
    label: range.label,
    from: range.start ? range.start.toISOString() : null,
    to: range.end.toISOString(),
    granularity,
    totals,
    previous: prevTotals && {
      revenue: prevTotals.revenue,
      orders: prevTotals.orders,
      revenueChangePercent: percentChange(totals.revenue, prevTotals.revenue),
      ordersChangePercent: percentChange(totals.orders, prevTotals.orders),
    },
    byType: Object.entries(byType).map(([name, v]) => ({ name, orders: v.orders, revenue: round2(v.revenue) })),
    byBranch: Object.entries(byBranch)
      .map(([name, v]) => ({ name, orders: v.orders, revenue: round2(v.revenue) }))
      .sort((a, b) => b.revenue - a.revenue),
    series: [...buckets.entries()].map(([key, v]) => ({
      key,
      label: labelForKey(key, granularity),
      revenue: round2(v.revenue),
      orders: v.orders,
    })),
    topItems: [...itemTotals.entries()]
      .map(([name, v]) => ({ name, quantity: v.quantity, revenue: round2(v.revenue) }))
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
      .slice(0, 10),
  };
}

function csvCell(value) {
  const s = String(value == null ? '' : value);
  // Spreadsheet programs run cells that start with = + - @ as formulas, so those are defused.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// One row per paid order, with no customer names or contact details.
function ordersToCsv(orders) {
  const header = ['Date (UK)', 'Order number', 'Branch', 'Type', 'Items', 'Subtotal', 'Discount', 'Delivery fee', 'Total'];
  const rows = orders.map((o) => {
    const p = londonParts(new Date(o.createdAt));
    const when = `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
    const itemCount = (o.items || []).reduce((sum, i) => sum + (i.quantity || 0), 0);
    return [when, o.orderNumber, o.branch, o.orderType, itemCount, round2(o.subtotal || 0), round2(o.discount || 0), round2(o.deliveryFee || 0), round2(o.total || 0)];
  });
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { PERIODS, ReportRangeError, resolveRange, previousRange, buildReport, ordersToCsv, londonStartOfDay, londonParts };
