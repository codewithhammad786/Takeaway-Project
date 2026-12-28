// Home page. One menu request feeds everything: the hero photos, the Buy One Get One Free offers,
// the category tiles, Popular Picks and More Deals. All photos come from the live menu, so they are
// always the dishes' real current photos (and change by themselves when a photo is replaced in Admin).

const OFFERS_CATEGORY = "Today's Offers";

// Tiles in "What are you craving?". `picks` are the preferred cover dishes (first one found wins);
// otherwise the first dish in the category that has an uploaded photo is used.
const HOME_CATEGORIES = [
  { label: 'Pizza', category: 'Pizza', categories: ['Pizza', 'Build Your Own Pizza', 'Calzone'], picks: ['Loaded Pepperoni', 'Meat Feast'] },
  { label: 'Burgers', category: 'Burgers', categories: ['Burgers'], picks: ['Cheat Day Burger', 'Cheeseburger'] },
  { label: 'Munch Boxes', category: 'Combo Munch Boxes', categories: ['Combo Munch Boxes', 'Grill Munch Boxes'], picks: ['Large Munch Box', 'Grill Munch Box'] },
  { label: 'Kebabs', category: 'Kebabs', categories: ['Kebabs'], picks: ['Donner Combo (Kebab)'] },
  { label: 'Wraps', category: 'Wraps', categories: ['Wraps'], picks: ['Peri Peri Chicken Wrap'] },
  { label: 'Grilled', category: 'Grilled', categories: ['Grilled'], picks: ['Whole Peri Peri Chicken'] },
  { label: 'Parmesan', category: 'Parmesan', categories: ['Parmesan'], picks: ['Inferno'] },
  { label: 'Sides', category: 'Sides', categories: ['Sides'], picks: ['Fries'] },
  { label: 'Sweet Treats', category: 'Sweet Treats', categories: ['Sweet Treats'], picks: ['Ultimate Brownie'] },
  { label: 'Milkshakes', category: 'Milkshakes', categories: ['Milkshakes'], picks: [] },
];

function coverImage(items, picks) {
  const withImage = items.filter((i) => i.image);
  for (const name of picks || []) {
    const hit = withImage.find((i) => i.name === name);
    if (hit) return hit.image;
  }
  const uploaded = withImage.find((i) => /^\/uploads\//.test(i.image));
  if (uploaded) return uploaded.image;
  return withImage.length ? withImage[0].image : null;
}

function isOffer(item) {
  return item.category === OFFERS_CATEGORY;
}

function renderTeaserCard(item) {
  const offer = isOffer(item);
  const hasPriceRange = item.variants.length > 1;
  const price = offer ? `2 for ${formatCurrency(item.variants[0].price)}` : formatCurrency(item.variants[0].price);
  const imageInner = item.image
    ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy" data-fallback="${escapeHtml(item.icon || '🍽️')}" />`
    : `<div class="deal-card-icon" style="background: ${foodIconGlowBackground(item.icon, 0.16)};">${foodIconSvg(item.icon, 44)}</div>`;
  const flag = offer
    ? `<span class="deal-card-flag deal-card-flag-bogof">🎁 Buy 1 Get 1 Free</span>`
    : item.badge
      ? `<span class="deal-card-flag">${escapeHtml(item.badge)}</span>`
      : item.popular
        ? `<span class="deal-card-flag deal-card-flag-popular">🔥 Popular</span>`
        : '';
  const categoryLabel = offer ? 'Buy One Get One Free' : item.category;
  const upgradeNote = offer && hasPriceRange ? '<span class="deal-card-upgrade">Upgrades available</span>' : '';

  return `
    <a class="deal-card" href="menu.html?category=${encodeURIComponent(item.category)}" data-item-id="${escapeHtml(item._id)}">
      <div class="deal-card-image-wrap">
        ${imageInner}
        ${flag}
        <button type="button" class="deal-card-quick-add" aria-label="Quick add ${escapeHtml(item.name)} to cart" data-quick-add>+</button>
        <span class="deal-card-price">${price}</span>
      </div>
      <div class="deal-card-info">
        <span class="deal-card-category">${escapeHtml(categoryLabel)}</span>
        <h3 class="deal-card-name">${escapeHtml(item.name)}</h3>
        ${upgradeNote}
      </div>
    </a>
  `;
}

function renderCarouselInto(carousel, items, { prevId, nextId, emptyMessage } = {}) {
  if (!items.length) {
    carousel.innerHTML = `<p class="empty-state">${escapeHtml(emptyMessage || 'Nothing to show yet.')}</p>`;
    return;
  }

  carousel.innerHTML = items.map(renderTeaserCard).join('');
  carousel.querySelectorAll('.deal-card-image-wrap img').forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        const iconKey = img.getAttribute('data-fallback');
        const fallback = document.createElement('div');
        fallback.className = 'deal-card-icon';
        fallback.style.background = foodIconGlowBackground(iconKey, 0.16);
        fallback.innerHTML = foodIconSvg(iconKey, 44);
        img.replaceWith(fallback);
      },
      { once: true }
    );
  });

  if (typeof openItemModal === 'function') {
    carousel.querySelectorAll('[data-quick-add]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (!hasGuestDetails()) {
          redirectToGuestGate('index.html');
          return;
        }

        const card = btn.closest('.deal-card');
        const item = items.find((i) => i._id === card.getAttribute('data-item-id'));
        if (item) openItemModal(item);
      });
    });
  }

  if (prevId) {
    document.getElementById(prevId)?.addEventListener('click', () => {
      carousel.scrollBy({ left: -280, behavior: 'smooth' });
    });
  }
  if (nextId) {
    document.getElementById(nextId)?.addEventListener('click', () => {
      carousel.scrollBy({ left: 280, behavior: 'smooth' });
    });
  }
}

// ---------- Hero photos ----------
// Photos the manager uploaded in Admin > Website Photos win. Otherwise the hero shows real photos of
// the menu's own dishes. The version number in the address changes with every upload, so a new
// photo shows up straight away.
async function setupHeroPhotos(items) {
  const main = document.getElementById('hero-photo');
  const accent = document.getElementById('hero-photo-accent');
  const third = document.getElementById('hero-photo-third');
  const fallback = document.getElementById('hero-emoji-fallback');
  if (!main) return;

  let versions = {};
  try {
    const res = await fetch('/api/site/images');
    if (res.ok) versions = await res.json();
  } catch (err) {
    // use the menu photos
  }

  const mainSrc = versions.heroMain ? `/api/site/image/heroMain?v=${versions.heroMain}` : coverImage(items, ['Loaded Pepperoni', 'Meat Feast']);
  const accentSrc = versions.heroAccent ? `/api/site/image/heroAccent?v=${versions.heroAccent}` : coverImage(items, ['Cheat Day Burger', 'Cheeseburger']);
  const thirdSrc = coverImage(items, ['Large Munch Box', 'Grill Munch Box']);

  const place = (img, src) => {
    if (!img) return;
    if (!src) {
      img.closest('.hp-photo').hidden = true;
      return;
    }
    img.addEventListener('error', () => { img.closest('.hp-photo').hidden = true; }, { once: true });
    img.src = src;
  };

  if (!mainSrc && !accentSrc && !thirdSrc) {
    if (fallback) fallback.hidden = false;
    document.querySelectorAll('.hp-photo').forEach((p) => { p.hidden = true; });
    return;
  }
  place(main, mainSrc);
  place(accent, accentSrc);
  place(third, thirdSrc);
}

// ---------- Category tiles ----------
function renderCategoryTiles(items) {
  const grid = document.getElementById('hp-categories');
  if (!grid) return;

  const tiles = HOME_CATEGORIES.map((c) => ({ ...c, group: items.filter((i) => c.categories.includes(i.category)) })).filter((c) => c.group.length);
  if (!tiles.length) {
    document.getElementById('categories').hidden = true;
    return;
  }

  grid.innerHTML = tiles
    .map((c) => {
      const src = coverImage(c.group, c.picks);
      const n = c.group.length;
      return `
        <a class="hp-cat" href="menu.html?category=${encodeURIComponent(c.category)}">
          ${src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" decoding="async" />` : ''}
          <span class="hp-cat-text"><strong>${escapeHtml(c.label)}</strong><span>${n} ${n === 1 ? 'item' : 'items'}</span></span>
        </a>
      `;
    })
    .join('');

  grid.querySelectorAll('img').forEach((img) => {
    img.addEventListener('error', () => img.remove(), { once: true });
  });
}

// ---------- Menu-driven sections ----------
function menuEndpoint() {
  const guest = (typeof getGuestDetails === 'function' && getGuestDetails()) || {};
  return guest.branch ? `/menu?branch=${encodeURIComponent(guest.branch)}` : '/menu';
}

function showLoadError(message) {
  ['deals-carousel', 'popular-items', 'more-deals-carousel'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = `<p class="empty-state">Couldn't load menu items: ${escapeHtml(message)}</p>`;
  });
}

function byLowestPrice(items) {
  return [...items].sort((a, b) => a.variants[0].price - b.variants[0].price);
}

async function loadHome() {
  let items;
  try {
    items = await apiRequest(menuEndpoint());
  } catch (err) {
    showLoadError(err.message);
    return;
  }

  setupHeroPhotos(items);
  renderCategoryTiles(items);

  const offers = byLowestPrice(items.filter(isOffer));
  if (offers.length) {
    renderCarouselInto(document.getElementById('deals-carousel'), offers, { prevId: 'deals-prev', nextId: 'deals-next' });
  } else {
    document.getElementById('deals').hidden = true;
  }

  renderCarouselInto(document.getElementById('popular-items'), items.filter((i) => i.popular), {
    prevId: 'popular-prev',
    nextId: 'popular-next',
    emptyMessage: 'No popular items right now — check out the full menu!',
  });

  const moreDeals = items.filter((i) => i.category === 'Popular Deals');
  if (moreDeals.length) {
    renderCarouselInto(document.getElementById('more-deals-carousel'), moreDeals, { prevId: 'more-deals-prev', nextId: 'more-deals-next' });
  } else {
    document.getElementById('more-deals').hidden = true;
  }
}

// ---------- Real reviews ----------
// Shows the real average and the best recent comments from reviews customers actually submitted
// (and the manager approved) — never made-up numbers. With no reviews the trust strip invites the
// first one and the reviews section stays hidden.
async function loadReviews() {
  const ratingEl = document.getElementById('trust-rating');
  const subEl = document.getElementById('trust-rating-sub');

  try {
    const reviews = await apiRequest('/reviews');
    if (!reviews.length) return;

    const avg = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
    if (ratingEl) ratingEl.textContent = `${avg.toFixed(1)}/5 Rating`;
    if (subEl) subEl.textContent = `From ${reviews.length} customer review${reviews.length === 1 ? '' : 's'}`;

    const best = reviews.filter((r) => r.rating >= 4 && r.comment).slice(0, 3);
    const section = document.getElementById('reviews');
    const grid = document.getElementById('hp-reviews-grid');
    if (!best.length || !section || !grid) return;

    document.getElementById('hp-reviews-summary').textContent = `${avg.toFixed(1)} out of 5 · ${reviews.length} review${reviews.length === 1 ? '' : 's'}`;
    grid.innerHTML = best
      .map(
        (r) => `
        <div class="review-card">
          <div class="review-card-stars" aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
          <p class="review-card-comment">“${escapeHtml(r.comment)}”</p>
          <p class="review-card-name">— ${escapeHtml(r.name)}</p>
        </div>`
      )
      .join('');
    section.hidden = false;
  } catch (err) {
    // Leave the defaults in place — not critical if this fails to load.
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const heroPhoto = document.getElementById('hero-photo');
  const fallback = document.getElementById('hero-emoji-fallback');
  if (heroPhoto && fallback) {
    // If even the main photo can't load, don't leave a blank hero — show the emoji instead.
    heroPhoto.addEventListener('error', () => { fallback.hidden = false; }, { once: true });
  }

  loadHome();
  loadReviews();
});
