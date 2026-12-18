const ADMIN_TOKEN_KEY = 'bunndough_admin_token';
const STATUS_OPTIONS = ['Pending', 'Preparing', 'Out for Delivery', 'Ready for Pickup', 'Completed'];

// Auto-print is a per-computer setting (localStorage, not tied to the manager account) — only the
// till/counter machine with a printer attached should have this on, so it can't follow a manager
// who logs in elsewhere.
const AUTO_PRINT_KEY = 'bunndough_admin_autoprint';
const AUTO_PRINT_SEEN_KEY = 'bunndough_admin_autoprint_seen';

let allOrders = [];
let pollTimer = null;

function getAdminToken() {
  return sessionStorage.getItem(ADMIN_TOKEN_KEY);
}

function setAdminToken(token) {
  sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
}

function clearAdminToken() {
  sessionStorage.removeItem(ADMIN_TOKEN_KEY);
}

async function adminRequest(path, options = {}) {
  const token = getAdminToken();
  const isFormData = options.body instanceof FormData;
  const res = await fetch(`/api/admin${path}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }

  if (!res.ok) {
    throw new Error((data && data.message) || `Request failed (${res.status})`);
  }
  return data;
}

function showLogin() {
  closeAdminDrawer();
  document.getElementById('admin-login').hidden = false;
  document.getElementById('admin-panel').hidden = true;
  document.getElementById('admin-logout-wrap').hidden = true;
}

function showPanel() {
  document.getElementById('admin-login').hidden = true;
  document.getElementById('admin-panel').hidden = false;
  document.getElementById('admin-logout-wrap').hidden = false;
}

// Renders an item's modifiers grouped under their real menu headings (e.g. "Choose your salad",
// "Choose your sauces") when available, falling back to a flat bullet list for orders placed before
// selectedGroups existed, or for pizza topping customization (which has no groups).
function describeItemModifiers(item, { groupClass, listClass }) {
  if (item.selectedGroups && item.selectedGroups.length) {
    return item.selectedGroups
      .map(
        (g) => `
      <div class="${groupClass}">
        <span class="${groupClass}-label">${escapeHtml(g.label)}:</span> ${g.choices.map(escapeHtml).join(', ')}
      </div>
    `
      )
      .join('');
  }
  if (item.selectedOptions && item.selectedOptions.length) {
    return `<ul class="${listClass}">${item.selectedOptions.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul>`;
  }
  return '';
}

function describeOrderItems(order) {
  return `
    <ul class="admin-order-item-list">
      ${order.items
        .map((i) => {
          const variant = i.variantLabel && i.variantLabel !== 'Regular' ? ` (${escapeHtml(i.variantLabel)})` : '';
          const options = describeItemModifiers(i, {
            groupClass: 'admin-order-item-group',
            listClass: 'admin-order-item-options',
          });
          return `
        <li>
          <div class="admin-order-item-line">
            <span>${i.quantity}× ${escapeHtml(i.name)}${variant}</span>
            <span>${formatCurrency(i.price * i.quantity)}</span>
          </div>
          ${options}
        </li>
      `;
        })
        .join('')}
    </ul>
  `;
}

function receiptHtml(order) {
  const itemBlocks = order.items
    .map((i) => {
      const variant = i.variantLabel && i.variantLabel !== 'Regular' ? ` (${escapeHtml(i.variantLabel)})` : '';
      const options = describeItemModifiers(i, { groupClass: 'r-mod-group', listClass: 'r-mods' });
      return `
        <div class="r-item">
          <p class="r-item-name">${escapeHtml(i.name)}${variant}</p>
          ${options}
          <p class="r-item-meta">Qty ${i.quantity} &middot; ${formatCurrency(i.price)} each &middot; <strong>${formatCurrency(i.price * i.quantity)}</strong></p>
        </div>
      `;
    })
    .join('<hr class="r-item-divider" />');

  const isPaid = order.paymentStatus === 'Paid';

  // Sized for an 80mm thermal receipt printer (roughly 72mm printable width) — plain, single-column,
  // system fonts only (no web fonts to wait on), no color/shadow/radius since thermal printers are
  // monochrome and those effects only cause dithering/misalignment on that hardware. Items render as
  // a full-width stacked list (not a multi-column table) so long names get the whole 72mm instead of
  // being squeezed into ~half of it and wrapping one word per line.
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<title>Receipt ${escapeHtml(order.orderNumber)}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    width: 72mm;
    margin: 0;
    padding: 0;
  }
  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    color: #000;
    background: #fff;
    padding: 3mm 3mm 4mm;
    font-size: 11px;
    line-height: 1.4;
  }
  .r-left { text-align: left; }
  .r-center { text-align: center; }
  .r-brand-name { font-size: 20px; font-weight: 800; letter-spacing: 0.03em; margin: 0; text-transform: uppercase; text-align: center; }
  .r-brand-tag { font-size: 9px; letter-spacing: 0.12em; text-transform: uppercase; color: #333; margin: 3px 0 0; text-align: center; }
  .r-divider { border: none; border-top: 1px dashed #000; margin: 7px 0; }
  .r-receipt-label { font-size: 10px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin: 8px 0 0; }
  .r-order-number { font-size: 10px; margin: 1px 0 0; color: #333; }
  .r-receipt-no { font-size: 13px; font-weight: 800; margin: 6px 0 0; }
  .r-order-date { font-size: 10.5px; margin: 6px 0 0; }
  .r-amount-paid { font-size: 12px; font-weight: 800; margin: 4px 0 0; }
  .r-footer-brand { font-size: 10px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; margin: 2px 0 0; }

  .r-section-title { font-size: 9.5px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin: 0 0 4px; border-bottom: 1px solid #000; padding-bottom: 2px; }
  .r-info-col { margin: 8px 0; }
  .r-info-col p { margin: 0 0 3px; font-size: 11px; }
  .r-info-col .r-label { font-weight: 600; display: inline-block; min-width: 42px; }

  .r-items-block { margin: 4px 0; }
  .r-item { padding: 5px 0; }
  .r-item-divider { border: none; border-top: 1px dotted #999; margin: 0; }
  .r-item-name { font-weight: 700; font-size: 11.5px; margin: 0; }
  .r-mods { margin: 3px 0 0; padding-left: 12px; font-size: 10px; }
  .r-mods li { margin-bottom: 1px; }
  .r-mod-group { margin: 3px 0 0; font-size: 10px; }
  .r-mod-group-label { font-weight: 700; }
  .r-item-meta { margin: 4px 0 0; font-size: 10px; color: #333; }

  .r-summary-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 11px; }
  .r-summary-row.total { border-top: 2px solid #000; margin-top: 5px; padding-top: 7px; font-weight: 800; font-size: 14px; letter-spacing: 0.02em; }

  .r-notes-box { margin: 8px 0; padding: 6px 8px; border: 1px dashed #000; }
  .r-notes-box h4 { font-size: 9.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; margin: 0 0 3px; }
  .r-notes-box p { margin: 0; font-size: 11px; font-style: italic; }

  .r-footer { text-align: center; margin-top: 4px; }
  .r-footer p { margin: 2px 0; font-size: 10px; }
</style>
</head>
<body>
  <p class="r-brand-name">Bun 'n Dough</p>
  <p class="r-brand-tag">Pizza . Burger . Grill</p>

  <p class="r-left r-receipt-label">Order Receipt</p>
  <p class="r-left r-order-number">#${escapeHtml(order.orderNumber)}</p>
  <p class="r-left r-order-date">${new Date(order.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>
  ${order.branch ? `<p class="r-left r-order-date">${escapeHtml(order.branch)} branch</p>` : ''}
  <p class="r-left r-amount-paid">${isPaid ? 'Amount Paid' : 'Amount Due'}: ${formatCurrency(order.total)}</p>

  <hr class="r-divider" />

  <div class="r-info-col">
    <div class="r-section-title">Customer</div>
    <p><span class="r-label">Name:</span> ${escapeHtml(order.customerName)}</p>
    <p><span class="r-label">Phone:</span> ${escapeHtml(order.phone)}</p>
    ${order.email ? `<p><span class="r-label">Email:</span> ${escapeHtml(order.email)}</p>` : ''}
  </div>
  <div class="r-info-col">
    <div class="r-section-title">${escapeHtml(order.orderType)}</div>
    ${
      order.orderType === 'Delivery'
        ? `
      <p><span class="r-label">Address:</span> ${escapeHtml(order.address)}</p>
      <p><span class="r-label">City:</span> ${escapeHtml(order.city)}</p>
      ${order.postcode ? `<p><span class="r-label">Postcode:</span> ${escapeHtml(order.postcode)}</p>` : ''}
    `
        : `<p>Collection</p>`
    }
  </div>

  <div class="r-items-block">
    <div class="r-section-title">Items</div>
    ${itemBlocks}
  </div>

  <hr class="r-divider" />
  <div class="r-summary-row"><span>Subtotal</span><span>${formatCurrency(order.subtotal)}</span></div>
  ${order.discount > 0 ? `<div class="r-summary-row"><span>Online discount</span><span>-${formatCurrency(order.discount)}</span></div>` : ''}
  ${order.deliveryFee > 0 ? `<div class="r-summary-row"><span>Delivery fee</span><span>${formatCurrency(order.deliveryFee)}</span></div>` : ''}
  <div class="r-summary-row total"><span>Total</span><span>${formatCurrency(order.total)}</span></div>

  ${order.notes ? `<div class="r-notes-box"><div class="r-section-title">Special Instructions</div><p>${escapeHtml(order.notes)}</p></div>` : ''}

  <hr class="r-divider" />
  <div class="r-footer">
    <p class="r-footer-brand">Bun 'n Dough</p>
  </div>

  <script>window.onload = () => window.print();</script>
</body>
</html>`;
}

function printReceipt(order) {
  const win = window.open('', '_blank', 'width=720,height=840');
  if (!win) {
    alert('Please allow pop-ups for this site to print receipts.');
    return;
  }
  win.document.write(receiptHtml(order));
  win.document.close();
}

// Prints a receipt via a throwaway hidden iframe instead of window.open() — used for auto-print so
// it can't be silently swallowed by the browser's pop-up blocker the way an unattended window.open()
// call from a polling loop (rather than a direct click) usually would be. The receipt's own
// `window.onload = () => window.print()` script still runs — inside the iframe, `window` refers to
// the iframe's own window, so it prints just that iframe's content.
function silentPrintReceipt(order) {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.style.visibility = 'hidden';
  document.body.appendChild(frame);

  const doc = frame.contentDocument || frame.contentWindow.document;
  doc.open();
  doc.write(receiptHtml(order));
  doc.close();

  setTimeout(() => frame.remove(), 8000);
}

function isAutoPrintEnabled() {
  return localStorage.getItem(AUTO_PRINT_KEY) === 'true';
}

function getAutoPrintSeenIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(AUTO_PRINT_SEEN_KEY) || '[]'));
  } catch (err) {
    return new Set();
  }
}

function saveAutoPrintSeenIds(idsSet) {
  localStorage.setItem(AUTO_PRINT_SEEN_KEY, JSON.stringify([...idsSet].slice(-300)));
}

// Marks every currently-known paid order as "already handled" — called the moment auto-print is
// switched on, so turning it on doesn't blast-print the entire order history, only orders that
// become Paid from that point forward.
function markAllCurrentOrdersAsSeen() {
  saveAutoPrintSeenIds(new Set(allOrders.filter((o) => o.paymentStatus === 'Paid').map((o) => o._id)));
}

function autoPrintNewOrders() {
  if (!isAutoPrintEnabled()) return;

  const seen = getAutoPrintSeenIds();
  const newlyPaid = allOrders.filter((o) => o.paymentStatus === 'Paid' && !seen.has(o._id));
  if (!newlyPaid.length) return;

  newlyPaid.forEach((order) => {
    silentPrintReceipt(order);
    seen.add(order._id);
  });
  saveAutoPrintSeenIds(seen);
}

// The three order pages in the sidebar share one panel and just filter it differently: "new" is
// everything not yet Completed, "completed" is only Completed ones, "all" is everything. Marking an
// order Completed therefore moves it from New Orders to Completed Orders on the next render.
let ordersView = 'new';

const ORDER_VIEW_TITLES = { new: 'New Orders', completed: 'Completed Orders', all: 'All Orders' };
const ORDER_VIEW_EMPTY = {
  new: 'No new orders right now.',
  completed: 'No completed orders yet.',
  all: 'No orders to show.',
};

function updateNewOrdersBadge() {
  const badge = document.getElementById('new-orders-badge');
  if (!badge) return;
  const count = allOrders.filter((o) => o.paymentStatus === 'Paid' && o.status !== 'Completed').length;
  badge.textContent = count;
  badge.hidden = count === 0;
}

function setOrdersView(view) {
  const changed = view !== ordersView;
  ordersView = ORDER_VIEW_TITLES[view] ? view : 'new';
  document.getElementById('admin-orders-title').textContent = ORDER_VIEW_TITLES[ordersView];
  if (changed) {
    document.getElementById('payment-filter').value = ordersView === 'all' ? 'all' : 'Paid';
  }
  renderOrders();
}

function renderOrders() {
  updateNewOrdersBadge();

  const filter = document.getElementById('payment-filter').value;
  const branchFilter = document.getElementById('branch-filter').value;
  const container = document.getElementById('admin-orders');
  let orders = allOrders;
  if (ordersView === 'new') orders = orders.filter((o) => o.status !== 'Completed');
  else if (ordersView === 'completed') orders = orders.filter((o) => o.status === 'Completed');
  if (filter !== 'all') orders = orders.filter((o) => o.paymentStatus === filter);
  if (branchFilter !== 'all') orders = orders.filter((o) => o.branch === branchFilter);

  if (!orders.length) {
    container.innerHTML = `<p class="empty-state">${ORDER_VIEW_EMPTY[ordersView]}</p>`;
    return;
  }

  container.innerHTML = orders
    .map(
      (order) => `
    <div class="admin-order-card" data-id="${escapeHtml(order._id)}">
      <div class="admin-order-head">
        <div>
          <strong>#${escapeHtml(order.orderNumber)}</strong>
          <span class="admin-pay-badge ${order.paymentStatus === 'Paid' ? 'paid' : 'unpaid'}">${escapeHtml(order.paymentStatus)}</span>
          ${order.branch ? `<span class="admin-branch-badge">${escapeHtml(order.branch)}</span>` : ''}
          ${
            order.receiptPrintedAt
              ? '<span class="admin-print-badge printed">🖨️ Printed</span>'
              : order.receiptPrintClaimedAt && order.paymentStatus === 'Paid'
              ? '<span class="admin-print-badge pending">🖨️ Sent to printer…</span>'
              : ''
          }
        </div>
        <span>${new Date(order.createdAt).toLocaleString('en-GB')}</span>
      </div>
      <div class="admin-order-body">
        <p><strong>${escapeHtml(order.customerName)}</strong> — ${escapeHtml(order.phone)} — ${escapeHtml(order.orderType)}${
        order.orderType === 'Delivery'
          ? ` (${escapeHtml(order.address)}, ${escapeHtml(order.city)}${order.postcode ? ' ' + escapeHtml(order.postcode) : ''})`
          : ''
      }</p>
        ${describeOrderItems(order)}
        ${order.notes ? `<p class="admin-order-notes">Notes: ${escapeHtml(order.notes)}</p>` : ''}
        <p><strong>Total: ${formatCurrency(order.total)}</strong></p>
      </div>
      <div class="admin-order-footer">
        <label>Status:
          <select data-status-select>
            ${STATUS_OPTIONS.map((s) => `<option value="${escapeHtml(s)}" ${s === order.status ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
          </select>
        </label>
        <div class="admin-order-actions">
          <button type="button" class="btn btn-outline admin-print-btn" data-print-receipt>🖨️ Print Receipt</button>
          ${order.paymentStatus === 'Paid' ? '<button type="button" class="btn btn-outline admin-print-btn" data-reprint>🧾 Send to Receipt Printer</button>' : ''}
          <button type="button" class="btn btn-outline admin-delete-btn" data-delete-order>🗑️ Delete</button>
        </div>
      </div>
    </div>
  `
    )
    .join('');

  container.querySelectorAll('.admin-order-card').forEach((card) => {
    const id = card.getAttribute('data-id');
    card.querySelector('[data-status-select]').addEventListener('change', async (e) => {
      const select = e.target;
      const previous = allOrders.find((o) => o._id === id)?.status;
      try {
        await adminRequest(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: select.value }) });
        const order = allOrders.find((o) => o._id === id);
        if (order) order.status = select.value;
        renderOrders();
      } catch (err) {
        alert(`Failed to update status: ${err.message}`);
        if (previous) select.value = previous;
      }
    });
    card.querySelector('[data-print-receipt]').addEventListener('click', () => {
      const order = allOrders.find((o) => o._id === id);
      if (order) printReceipt(order);
    });
    const reprintBtn = card.querySelector('[data-reprint]');
    if (reprintBtn) {
      reprintBtn.addEventListener('click', async () => {
        reprintBtn.disabled = true;
        try {
          const updated = await adminRequest(`/orders/${id}/reprint`, { method: 'PATCH' });
          const index = allOrders.findIndex((o) => o._id === id);
          if (index >= 0) allOrders[index] = updated;
          renderOrders();
        } catch (err) {
          alert(`Failed to send to the receipt printer: ${err.message}`);
          reprintBtn.disabled = false;
        }
      });
    }
    card.querySelector('[data-delete-order]').addEventListener('click', async () => {
      const order = allOrders.find((o) => o._id === id);
      if (!confirm(`Delete order #${order ? order.orderNumber : ''}? This can't be undone.`)) return;

      try {
        await adminRequest(`/orders/${id}`, { method: 'DELETE' });
        allOrders = allOrders.filter((o) => o._id !== id);
        renderOrders();
      } catch (err) {
        alert(`Failed to delete order: ${err.message}`);
      }
    });
  });
}

async function loadOrders() {
  try {
    allOrders = await adminRequest('/orders');
    renderOrders();
    autoPrintNewOrders();
    document.getElementById('admin-last-updated').textContent = `Updated ${new Date().toLocaleTimeString('en-GB')}`;
  } catch (err) {
    if (pollTimer) clearInterval(pollTimer);
    clearAdminToken();
    showLogin();
  }
}

function startPolling() {
  loadOrders();
  pollTimer = setInterval(loadOrders, 15000);
  loadDashboard();
}

let allMenuItems = [];
let menuImagesLoaded = false;

function renderMenuImages() {
  const container = document.getElementById('admin-menu-images');
  const categoryFilter = document.getElementById('image-category-filter').value;
  const items = categoryFilter === 'all' ? allMenuItems : allMenuItems.filter((i) => i.category === categoryFilter);

  if (!items.length) {
    container.innerHTML = '<p class="empty-state">No menu items to show.</p>';
    return;
  }

  container.innerHTML = items
    .map(
      (item) => `
    <div class="admin-image-card" data-id="${escapeHtml(item._id)}">
      <img class="admin-image-preview" src="${escapeHtml(item.image || '')}" alt="${escapeHtml(item.name)}" />
      <div class="admin-image-info">
        <strong>${escapeHtml(item.name)}</strong>
        <span class="admin-image-category">${escapeHtml(item.category)}</span>
      </div>
      <div class="admin-image-actions">
        <label class="btn btn-outline admin-image-upload-btn">
          Upload Photo
          <input type="file" accept="image/jpeg,image/png,image/webp" data-image-input hidden />
        </label>
        <button type="button" class="btn btn-outline admin-delete-btn" data-delete-item>🗑️ Delete</button>
      </div>
      <span class="admin-image-status" data-image-status></span>
    </div>
  `
    )
    .join('');

  container.querySelectorAll('.admin-image-card').forEach((card) => {
    const id = card.getAttribute('data-id');
    const input = card.querySelector('[data-image-input]');
    const status = card.querySelector('[data-image-status]');
    const preview = card.querySelector('.admin-image-preview');
    if (preview) {
      preview.addEventListener('error', () => { preview.style.display = 'none'; }, { once: true });
    }

    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;

      status.textContent = 'Uploading…';
      try {
        const formData = new FormData();
        formData.append('image', file);
        const updated = await adminRequest(`/menu/${id}/image`, { method: 'POST', body: formData });

        const item = allMenuItems.find((i) => i._id === id);
        if (item) item.image = updated.image;

        const preview = card.querySelector('.admin-image-preview');
        preview.src = `${updated.image}?t=${Date.now()}`;
        preview.style.display = '';

        status.textContent = 'Saved ✓';
        setTimeout(() => {
          status.textContent = '';
        }, 2000);
      } catch (err) {
        status.textContent = `Failed: ${err.message}`;
      } finally {
        input.value = '';
      }
    });

    card.querySelector('[data-delete-item]').addEventListener('click', async () => {
      const item = allMenuItems.find((i) => i._id === id);
      if (!confirm(`Delete "${item ? item.name : 'this item'}" from the menu? This can't be undone.`)) return;

      try {
        await adminRequest(`/menu/${id}`, { method: 'DELETE' });
        allMenuItems = allMenuItems.filter((i) => i._id !== id);
        renderMenuImages();
      } catch (err) {
        alert(`Failed to delete menu item: ${err.message}`);
      }
    });
  });
}

function populateImageCategoryFilter() {
  const select = document.getElementById('image-category-filter');
  const categories = [...new Set(allMenuItems.map((i) => i.category))].sort();
  select.innerHTML =
    '<option value="all">All Categories</option>' +
    categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
}

async function loadMenuItems() {
  const container = document.getElementById('admin-menu-images');
  container.innerHTML = '<p class="loading">Loading menu items…</p>';
  try {
    allMenuItems = await adminRequest('/menu');
    populateImageCategoryFilter();
    renderMenuImages();
    menuImagesLoaded = true;
  } catch (err) {
    container.innerHTML = `<p class="empty-state">Failed to load menu items: ${escapeHtml(err.message)}</p>`;
  }
}

let allReviews = [];
let reviewsLoaded = false;

function renderReviews() {
  const filter = document.getElementById('review-filter').value;
  const container = document.getElementById('admin-reviews');
  const reviews =
    filter === 'all' ? allReviews : allReviews.filter((r) => (filter === 'approved' ? r.approved : !r.approved));

  if (!reviews.length) {
    container.innerHTML = '<p class="empty-state">No reviews to show.</p>';
    return;
  }

  container.innerHTML = reviews
    .map(
      (review) => `
    <div class="admin-review-card" data-id="${escapeHtml(review._id)}">
      <div class="admin-review-head">
        <div>
          <strong>${escapeHtml(review.name)}</strong>
          <span class="admin-review-stars">${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</span>
        </div>
        <span class="admin-pay-badge ${review.approved ? 'paid' : 'unpaid'}">${review.approved ? 'Approved' : 'Pending'}</span>
      </div>
      <p class="admin-review-comment">${escapeHtml(review.comment)}</p>
      <div class="admin-review-actions">
        ${!review.approved ? '<button type="button" class="btn btn-primary" data-approve-review>Approve</button>' : ''}
        <button type="button" class="btn btn-outline" data-delete-review>Delete</button>
      </div>
    </div>
  `
    )
    .join('');

  container.querySelectorAll('.admin-review-card').forEach((card) => {
    const id = card.getAttribute('data-id');

    const approveBtn = card.querySelector('[data-approve-review]');
    if (approveBtn) {
      approveBtn.addEventListener('click', async () => {
        try {
          await adminRequest(`/reviews/${id}/approve`, { method: 'PATCH' });
          const review = allReviews.find((r) => r._id === id);
          if (review) review.approved = true;
          renderReviews();
        } catch (err) {
          alert(`Failed to approve review: ${err.message}`);
        }
      });
    }

    card.querySelector('[data-delete-review]').addEventListener('click', async () => {
      if (!confirm('Delete this review?')) return;
      try {
        await adminRequest(`/reviews/${id}`, { method: 'DELETE' });
        allReviews = allReviews.filter((r) => r._id !== id);
        renderReviews();
      } catch (err) {
        alert(`Failed to delete review: ${err.message}`);
      }
    });
  });
}

async function loadReviews() {
  const container = document.getElementById('admin-reviews');
  container.innerHTML = '<p class="loading">Loading reviews…</p>';
  try {
    allReviews = await adminRequest('/reviews');
    renderReviews();
    reviewsLoaded = true;
  } catch (err) {
    container.innerHTML = `<p class="empty-state">Failed to load reviews: ${escapeHtml(err.message)}</p>`;
  }
}

let dashboardLoaded = false;
let dealsLoaded = false;

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// SVG line/area chart for the last 7 days of real earnings — no charting library needed. Gradient
// stops are styled via CSS classes rather than inline stop-color="var(...)" attributes, since plain
// SVG attributes don't evaluate CSS var() — only actual CSS property declarations do.
function renderEarningsChart(last7Days) {
  const container = document.getElementById('dashboard-chart');
  if (!container) return;

  if (!last7Days.length) {
    container.innerHTML = '<p class="empty-state">No earnings data yet.</p>';
    return;
  }

  const width = 600;
  const height = 220;
  const padX = 36;
  const padY = 28;
  const max = Math.max(...last7Days.map((d) => d.total), 1);
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const step = last7Days.length > 1 ? innerW / (last7Days.length - 1) : 0;

  const points = last7Days.map((d, i) => ({
    x: padX + step * i,
    y: padY + innerH - (d.total / max) * innerH,
    ...d,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const y = padY + innerH * t;
      return `<line class="chart-grid-line" x1="${padX}" y1="${y.toFixed(1)}" x2="${width - padX}" y2="${y.toFixed(1)}" />`;
    })
    .join('');

  const dots = points
    .map(
      (p) => `
      <g>
        <circle class="chart-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" />
        <text class="chart-dot-label" x="${p.x.toFixed(1)}" y="${(p.y - 12).toFixed(1)}" text-anchor="middle">${escapeHtml(formatCurrency(p.total))}</text>
        <text class="chart-day-label" x="${p.x.toFixed(1)}" y="${height - 6}" text-anchor="middle">${WEEKDAY_LABELS[new Date(p.date).getDay()]}</text>
      </g>
    `
    )
    .join('');

  container.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Earnings over the last 7 days">
      <defs>
        <linearGradient id="chart-area-fill" x1="0" y1="0" x2="0" y2="1">
          <stop class="chart-gradient-start" offset="0%" />
          <stop class="chart-gradient-end" offset="100%" />
        </linearGradient>
      </defs>
      ${gridLines}
      <path class="chart-area" d="${areaPath}" fill="url(#chart-area-fill)" />
      <path class="chart-line" d="${linePath}" fill="none" />
      ${dots}
    </svg>
  `;
}

function renderDashboard(stats) {
  document.getElementById('stat-today').textContent = formatCurrency(stats.today);
  document.getElementById('stat-week').textContent = formatCurrency(stats.thisWeek);
  document.getElementById('stat-month').textContent = formatCurrency(stats.thisMonth);
  document.getElementById('stat-orders').textContent = stats.totalPaidOrders;

  renderEarningsChart(stats.last7Days);

  const topItemsList = document.getElementById('dashboard-top-items');
  if (!stats.topItems.length) {
    topItemsList.innerHTML = '<li class="empty-state">No sales yet.</li>';
  } else {
    topItemsList.innerHTML = stats.topItems
      .map(
        (item, i) => `
      <li>
        <span class="dashboard-top-rank">#${i + 1}</span>
        <span class="dashboard-top-name">${escapeHtml(item.name)}</span>
        <strong>${item.quantity} sold</strong>
      </li>
    `
      )
      .join('');
  }
}

async function loadDashboard() {
  try {
    const stats = await adminRequest('/stats');
    renderDashboard(stats);
    dashboardLoaded = true;
  } catch (err) {
    document.getElementById('dashboard-chart').innerHTML = `<p class="empty-state">Failed to load stats: ${escapeHtml(err.message)}</p>`;
  }
}

// On phones the sidebar is an off-canvas drawer opened from the header's Menu button. It's a plain
// body class so the CSS owns all the sliding/backdrop behaviour; desktop ignores it entirely.
function setAdminDrawer(open) {
  document.body.classList.toggle('admin-drawer-open', open);
  const toggle = document.getElementById('admin-menu-toggle');
  if (toggle) {
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
}

function closeAdminDrawer() {
  setAdminDrawer(false);
}

function switchAdminTab(tab) {
  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
  });
  const isOrdersTab = tab.startsWith('orders-');
  const panelId = isOrdersTab ? 'orders' : tab;
  document.querySelectorAll('.admin-tab-panel').forEach((panel) => {
    panel.hidden = panel.id !== `admin-tab-${panelId}`;
  });

  if (isOrdersTab) {
    setOrdersView(tab.slice('orders-'.length));
  }
  closeAdminDrawer();

  if (tab === 'dashboard' && !dashboardLoaded) {
    loadDashboard();
  }
  if (tab === 'images' && !menuImagesLoaded) {
    loadMenuItems();
  }
  if (tab === 'reviews' && !reviewsLoaded) {
    loadReviews();
  }
  if (tab === 'deals' && !dealsLoaded) {
    loadDealsRecipientCount();
  }
  if (tab === 'settings') {
    loadPrinterSettings();
  }
  if (tab === 'sales') {
    loadSalesReport();
  }
  if (tab === 'photos') {
    loadSitePhotos();
  }
}

// ---------- Sales reports ----------
let salesRequestId = 0;

function showSalesFeedback(message) {
  const feedback = document.getElementById('sales-feedback');
  feedback.textContent = message || '';
  feedback.className = 'feedback error';
  feedback.hidden = !message;
}

function salesQueryString() {
  const period = document.getElementById('sales-period').value;
  const params = new URLSearchParams({ period });
  if (period === 'custom') {
    params.set('from', document.getElementById('sales-from').value);
    params.set('to', document.getElementById('sales-to').value);
  }
  return params.toString();
}

function renderSalesChart(series, granularity) {
  const container = document.getElementById('sales-chart');
  const unit = { day: 'day', week: 'week', month: 'month' }[granularity];
  document.getElementById('sales-chart-title').textContent = `Sales per ${unit}`;

  if (!series.length || series.every((b) => b.revenue === 0)) {
    container.innerHTML = '<p class="empty-state">No paid orders in this period.</p>';
    return;
  }

  const width = 720;
  const height = 260;
  const padLeft = 8;
  const padRight = 8;
  const padTop = 26;
  const padBottom = 44;
  const max = Math.max(...series.map((b) => b.revenue));
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const slot = innerW / series.length;
  const barW = Math.max(2, Math.min(40, slot * 0.7));
  const labelEvery = Math.ceil(series.length / 12);
  const showValues = series.length <= 14;

  const bars = series
    .map((b, i) => {
      const h = max ? (b.revenue / max) * innerH : 0;
      const x = padLeft + slot * i + (slot - barW) / 2;
      const y = padTop + innerH - h;
      const cx = x + barW / 2;
      const label =
        i % labelEvery === 0
          ? `<text class="chart-day-label" x="${cx.toFixed(1)}" y="${height - 22}" text-anchor="middle">${escapeHtml(b.label)}</text>`
          : '';
      const value =
        showValues && b.revenue > 0
          ? `<text class="chart-dot-label" x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle">${escapeHtml(formatCurrency(b.revenue))}</text>`
          : '';
      return `<g><title>${escapeHtml(b.label)}: ${escapeHtml(formatCurrency(b.revenue))} from ${b.orders} order(s)</title><rect class="sales-bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, b.revenue > 0 ? 1 : 0).toFixed(1)}" rx="3" />${value}${label}</g>`;
    })
    .join('');

  container.innerHTML = `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Sales per ${unit}"><line class="chart-grid-line" x1="${padLeft}" y1="${padTop + innerH}" x2="${width - padRight}" y2="${padTop + innerH}" />${bars}</svg>`;
}

function renderShareRows(containerId, rows) {
  const container = document.getElementById(containerId);
  const total = rows.reduce((sum, r) => sum + r.revenue, 0);
  if (!rows.length || total === 0) {
    container.innerHTML = '<p class="empty-state">No sales yet.</p>';
    return;
  }
  container.innerHTML = rows
    .map((r) => {
      const pct = total ? Math.round((r.revenue / total) * 100) : 0;
      return `<div class="sales-share-row"><div class="sales-share-head"><span>${escapeHtml(r.name)}</span><strong>${escapeHtml(formatCurrency(r.revenue))}</strong></div><div class="sales-share-track"><div class="sales-share-fill" style="width: ${pct}%"></div></div><span class="sales-share-note">${r.orders} order(s) · ${pct}%</span></div>`;
    })
    .join('');
}

function renderSalesReport(report) {
  const t = report.totals;
  document.getElementById('sales-revenue').textContent = formatCurrency(t.revenue);
  document.getElementById('sales-orders').textContent = t.orders;
  document.getElementById('sales-average').textContent = formatCurrency(t.averageOrder);

  const changeEl = document.getElementById('sales-change');
  const noteEl = document.getElementById('sales-change-note');
  changeEl.className = 'dashboard-stat-value';
  if (report.previous && report.previous.revenueChangePercent !== null) {
    const pct = report.previous.revenueChangePercent;
    changeEl.textContent = `${pct > 0 ? '+' : ''}${pct}%`;
    changeEl.classList.add(pct >= 0 ? 'sales-up' : 'sales-down');
    noteEl.textContent = `Before: ${formatCurrency(report.previous.revenue)} from ${report.previous.orders} order(s)`;
  } else {
    changeEl.textContent = '—';
    noteEl.textContent = report.previous ? 'Nothing sold in the period before.' : 'Not available for this period.';
  }

  const from = report.from ? new Date(report.from) : null;
  const to = new Date(report.to);
  const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
  document.getElementById('sales-range-note').textContent = `${report.label}: ${from ? fmt(from) : 'first order'} to ${fmt(new Date(to.getTime() - 1))}`;

  renderSalesChart(report.series, report.granularity);
  renderShareRows('sales-by-type', report.byType);
  renderShareRows('sales-by-branch', report.byBranch);

  const top = document.getElementById('sales-top-items');
  top.innerHTML = report.topItems.length
    ? report.topItems
        .map((item, i) => `<li><span class="dashboard-top-rank">#${i + 1}</span><span class="dashboard-top-name">${escapeHtml(item.name)}</span><strong>${item.quantity} sold</strong></li>`)
        .join('')
    : '<li class="empty-state">No sales yet.</li>';

  document.getElementById('sales-extras').innerHTML = `
    <li><span>Items sold</span><strong>${t.itemsSold}</strong></li>
    <li><span>Delivery fees collected</span><strong>${escapeHtml(formatCurrency(t.deliveryFees))}</strong></li>
    <li><span>Online discounts given</span><strong>${escapeHtml(formatCurrency(t.discount))}</strong></li>`;
}

async function loadSalesReport() {
  const period = document.getElementById('sales-period').value;
  document.getElementById('sales-custom').hidden = period !== 'custom';
  if (period === 'custom' && (!document.getElementById('sales-from').value || !document.getElementById('sales-to').value)) {
    return; // wait until both dates are chosen
  }

  showSalesFeedback('');
  const requestId = ++salesRequestId;
  try {
    const report = await adminRequest(`/sales?${salesQueryString()}`);
    if (requestId !== salesRequestId) return;
    renderSalesReport(report);
  } catch (err) {
    if (requestId !== salesRequestId) return;
    showSalesFeedback(err.message);
  }
}

async function downloadSalesCsv() {
  try {
    const res = await fetch(`/api/admin/sales/export?${salesQueryString()}`, {
      headers: { Authorization: `Bearer ${getAdminToken()}` },
    });
    if (!res.ok) {
      let message = `Download failed (${res.status})`;
      try {
        message = (await res.json()).message || message;
      } catch (e) {
        // keep the generic message
      }
      throw new Error(message);
    }
    const blob = await res.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `bunndough-sales-${document.getElementById('sales-period').value}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  } catch (err) {
    showSalesFeedback(err.message);
  }
}

// ---------- Website photos ----------
const DEFAULT_SITE_PHOTOS = {
  heroMain: 'https://images.pexels.com/photos/1435907/pexels-photo-1435907.jpeg?auto=compress&cs=tinysrgb&w=900',
  heroAccent: 'https://images.pexels.com/photos/2119758/pexels-photo-2119758.jpeg?auto=compress&cs=tinysrgb&w=500',
};
const SITE_PHOTO_MAX_SIDE = { heroMain: 1200, heroAccent: 700 };

function photoCard(slot) {
  return document.querySelector(`.photo-card[data-slot="${slot}"]`);
}

function showPhotoFeedback(slot, message, type) {
  const feedback = photoCard(slot).querySelector('[data-photo-feedback]');
  feedback.textContent = message;
  feedback.className = `feedback ${type}`;
  feedback.hidden = false;
}

function setPhotoPreview(slot, version) {
  const img = photoCard(slot).querySelector('.photo-preview');
  img.src = version ? `/api/site/image/${slot}?v=${version}` : DEFAULT_SITE_PHOTOS[slot];
}

async function loadSitePhotos() {
  try {
    const res = await fetch('/api/site/images', { cache: 'no-store' });
    const versions = res.ok ? await res.json() : {};
    Object.keys(DEFAULT_SITE_PHOTOS).forEach((slot) => setPhotoPreview(slot, versions[slot]));
  } catch (err) {
    Object.keys(DEFAULT_SITE_PHOTOS).forEach((slot) => setPhotoPreview(slot, null));
  }
}

// Phone photos are often 5-10 MB. They are shrunk in the browser first (the page only ever shows
// them small), which also makes the upload fast on a mobile connection.
async function shrinkPhoto(file, maxSide) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare that photo'))), 'image/jpeg', 0.86);
  });
}

async function uploadSitePhoto(slot, file) {
  showPhotoFeedback(slot, 'Uploading…', 'success');
  try {
    const blob = await shrinkPhoto(file, SITE_PHOTO_MAX_SIDE[slot]);
    const formData = new FormData();
    formData.append('image', blob, 'photo.jpg');
    const { version } = await adminRequest(`/site-images/${slot}`, { method: 'POST', body: formData });
    setPhotoPreview(slot, version);
    showPhotoFeedback(slot, 'Saved. Your home page now shows this photo.', 'success');
  } catch (err) {
    showPhotoFeedback(slot, `Could not save that photo: ${err.message}`, 'error');
  }
}

async function resetSitePhoto(slot) {
  if (!confirm('Go back to the default photo?')) return;
  try {
    await adminRequest(`/site-images/${slot}`, { method: 'DELETE' });
    setPhotoPreview(slot, null);
    showPhotoFeedback(slot, 'Back to the default photo.', 'success');
  } catch (err) {
    showPhotoFeedback(slot, err.message, 'error');
  }
}

// The receipt printer's web address contains a secret key kept in the database, created and
// rotated here — so it can be set up without any access to the hosting dashboard.
function showPrinterFeedback(message, type) {
  const feedback = document.getElementById('admin-printer-feedback');
  feedback.textContent = message;
  feedback.className = `feedback ${type}`;
  feedback.hidden = false;
}

function renderPrinterSettings(key) {
  const urlInput = document.getElementById('admin-printer-url');
  const copyBtn = document.getElementById('admin-printer-copy');
  const testLink = document.getElementById('admin-printer-test');
  const generateBtn = document.getElementById('admin-printer-generate');
  const url = key ? `${window.location.origin}/api/printer/sdp?key=${key}` : '';

  urlInput.value = url;
  copyBtn.disabled = !key;
  testLink.hidden = !key;
  if (key) testLink.href = url;
  generateBtn.textContent = key ? 'Generate new key' : 'Create printer key';
  currentPrinterUrl = url;
  renderPrinterCommand();
}

// One line that downloads the receipt program from this site and starts it with the right address —
// for pasting into Termux on an Android tablet (or any computer with Node.js).
let currentPrinterUrl = '';
const PRINTER_IP_KEY = 'bunndough_printer_ip';

function renderPrinterCommand() {
  const ip = document.getElementById('admin-printer-ip').value.trim();
  const box = document.getElementById('admin-printer-command');
  const copyBtn = document.getElementById('admin-printer-command-copy');
  const ready = currentPrinterUrl && /^[A-Za-z0-9.-]+$/.test(ip);
  box.value = ready ? `curl -sO ${window.location.origin}/print-bridge.js && node print-bridge.js "${currentPrinterUrl}" ${ip}` : '';
  copyBtn.disabled = !ready;
}

async function loadPrinterSettings() {
  try {
    const { key } = await adminRequest('/settings/printer');
    renderPrinterSettings(key);
  } catch (err) {
    showPrinterFeedback(`Couldn't load the printer settings: ${err.message}`, 'error');
  }
}

async function loadDealsRecipientCount() {
  const countEl = document.getElementById('deals-recipient-count');
  try {
    const { count } = await adminRequest('/campaigns/recipients-count');
    countEl.textContent = count;
    dealsLoaded = true;
  } catch (err) {
    countEl.textContent = '?';
  }
}

function resetLoginForm() {
  document.getElementById('admin-login-submit').textContent = 'Log In';
  document.getElementById('admin-login-form').reset();
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('admin-login-form');
  const loginFeedback = document.getElementById('admin-login-feedback');
  const submitBtn = document.getElementById('admin-login-submit');

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginFeedback.hidden = true;

    const password = document.getElementById('admin-password').value;
    submitBtn.disabled = true;
    try {
      const { token } = await adminRequest('/login', { method: 'POST', body: JSON.stringify({ password }) });
      setAdminToken(token);
      resetLoginForm();
      showPanel();
      startPolling();
    } catch (err) {
      loginFeedback.textContent = err.message;
      loginFeedback.hidden = false;
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById('admin-logout').addEventListener('click', () => {
    clearAdminToken();
    if (pollTimer) clearInterval(pollTimer);
    dashboardLoaded = false;
    menuImagesLoaded = false;
    reviewsLoaded = false;
    resetLoginForm();
    switchAdminTab('dashboard');
    showLogin();
  });

  document.getElementById('payment-filter').addEventListener('change', renderOrders);
  document.getElementById('branch-filter').addEventListener('change', renderOrders);

  const autoPrintToggle = document.getElementById('autoprint-toggle');
  autoPrintToggle.checked = isAutoPrintEnabled();
  autoPrintToggle.addEventListener('change', () => {
    localStorage.setItem(AUTO_PRINT_KEY, autoPrintToggle.checked ? 'true' : 'false');
    if (autoPrintToggle.checked) {
      markAllCurrentOrdersAsSeen();
    }
  });

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.getAttribute('data-tab')));
  });

  document.getElementById('admin-menu-toggle').addEventListener('click', () => {
    setAdminDrawer(!document.body.classList.contains('admin-drawer-open'));
  });
  document.getElementById('admin-drawer-close').addEventListener('click', closeAdminDrawer);
  document.getElementById('admin-drawer-backdrop').addEventListener('click', closeAdminDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAdminDrawer();
  });

  document.getElementById('admin-footer-settings-link').addEventListener('click', () => {
    if (document.getElementById('admin-panel').hidden) return;
    switchAdminTab('settings');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('image-category-filter').addEventListener('change', renderMenuImages);
  document.getElementById('review-filter').addEventListener('change', renderReviews);

  document.getElementById('admin-printer-generate').addEventListener('click', async () => {
    const hasKey = !document.getElementById('admin-printer-copy').disabled;
    if (hasKey && !confirm('Create a new key? The old printer address will stop working until you enter the new one in the printer.')) {
      return;
    }
    try {
      const { key } = await adminRequest('/settings/printer/regenerate', { method: 'POST' });
      renderPrinterSettings(key);
      showPrinterFeedback('Printer key created. Copy the address into the printer\'s Server Direct Print settings.', 'success');
    } catch (err) {
      showPrinterFeedback(err.message, 'error');
    }
  });

  document.getElementById('sales-period').addEventListener('change', loadSalesReport);
  document.getElementById('sales-apply').addEventListener('click', loadSalesReport);
  document.getElementById('sales-export').addEventListener('click', downloadSalesCsv);

  document.querySelectorAll('.photo-card').forEach((card) => {
    const slot = card.getAttribute('data-slot');
    const input = card.querySelector('[data-photo-input]');
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (file) await uploadSitePhoto(slot, file);
      input.value = '';
    });
    card.querySelector('[data-photo-reset]').addEventListener('click', () => resetSitePhoto(slot));
  });

  const printerIpInput = document.getElementById('admin-printer-ip');
  try {
    printerIpInput.value = localStorage.getItem(PRINTER_IP_KEY) || '';
  } catch (err) {
    // storage unavailable — the field just starts empty
  }
  printerIpInput.addEventListener('input', () => {
    try {
      localStorage.setItem(PRINTER_IP_KEY, printerIpInput.value.trim());
    } catch (err) {
      // not remembered, still works
    }
    renderPrinterCommand();
  });

  document.getElementById('admin-printer-command-copy').addEventListener('click', async () => {
    const box = document.getElementById('admin-printer-command');
    try {
      await navigator.clipboard.writeText(box.value);
    } catch (err) {
      box.select();
      document.execCommand('copy');
    }
    showPrinterFeedback('Command copied. Paste it into Termux (or a command window) and press Enter.', 'success');
  });

  document.getElementById('admin-printer-copy').addEventListener('click', async () => {
    const urlInput = document.getElementById('admin-printer-url');
    try {
      await navigator.clipboard.writeText(urlInput.value);
    } catch (err) {
      urlInput.select();
      document.execCommand('copy');
    }
    showPrinterFeedback('Address copied.', 'success');
  });

  document.getElementById('admin-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = document.getElementById('admin-password-feedback');
    feedback.hidden = true;

    const currentPassword = document.getElementById('admin-current-password').value;
    const newPassword = document.getElementById('admin-new-password').value;
    const confirmPassword = document.getElementById('admin-confirm-password').value;

    if (newPassword !== confirmPassword) {
      feedback.textContent = 'New passwords do not match';
      feedback.className = 'feedback error';
      feedback.hidden = false;
      return;
    }

    try {
      await adminRequest('/settings/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      feedback.textContent = 'Password updated successfully.';
      feedback.className = 'feedback success';
      feedback.hidden = false;
      e.target.reset();
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'feedback error';
      feedback.hidden = false;
    }
  });

  document.getElementById('deals-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = document.getElementById('deals-feedback');
    feedback.hidden = true;

    const subject = document.getElementById('deal-subject').value.trim();
    const message = document.getElementById('deal-message').value.trim();
    const recipientCount = document.getElementById('deals-recipient-count').textContent;

    if (!confirm(`Send "${subject}" to ${recipientCount} customer(s) by email now? This can't be undone.`)) {
      return;
    }

    const sendBtn = document.getElementById('deals-send-btn');
    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending…';

    try {
      const result = await adminRequest('/campaigns/send', {
        method: 'POST',
        body: JSON.stringify({ subject, message }),
      });
      feedback.textContent = `Sent to ${result.sent} of ${result.total} customer(s)${result.failed ? ` — ${result.failed} failed to send` : ''}.`;
      feedback.className = `feedback ${result.failed ? 'error' : 'success'}`;
      feedback.hidden = false;
      if (!result.failed) e.target.reset();
    } catch (err) {
      feedback.textContent = err.message;
      feedback.className = 'feedback error';
      feedback.hidden = false;
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send to All Customers';
    }
  });

  if (getAdminToken()) {
    showPanel();
    startPolling();
  } else {
    showLogin();
  }
});
