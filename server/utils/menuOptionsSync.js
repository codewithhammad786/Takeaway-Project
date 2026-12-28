// Keeps the Munch Box choices (pizza, burger, salad, sauces, drink...) on the LIVE menu in step with
// server/seed/seedData.js. Running `npm run seed` wipes and re-creates every menu item (and so loses
// uploaded photos), so it can't be used on a running shop. Instead, each time the server starts this
// updates ONLY the `optionGroups` of the Munch Box items, matched by name + category. Prices, photos,
// availability and everything else on those items are left alone, and nothing is created or deleted.
const MenuItem = require('../models/MenuItem');
const seedData = require('../seed/seedData');

const SYNCED_CATEGORIES = ['Combo Munch Boxes', 'Grill Munch Boxes'];

function plain(groups) {
  return JSON.parse(JSON.stringify(groups || []));
}

async function syncMunchBoxOptions(model = MenuItem) {
  const wanted = seedData.filter((item) => SYNCED_CATEGORIES.includes(item.category));
  let updated = 0;
  for (const item of wanted) {
    const optionGroups = plain(item.optionGroups);
    const current = await model.findOne({ name: item.name, category: item.category }).select('optionGroups').lean();
    if (!current) continue; // item isn't on the live menu: never create it here
    if (JSON.stringify(plain(current.optionGroups)) === JSON.stringify(optionGroups)) continue;
    await model.updateOne({ _id: current._id }, { $set: { optionGroups } });
    updated += 1;
  }
  if (updated) console.log(`Menu: updated choices on ${updated} Munch Box item(s).`);
  return updated;
}

module.exports = { syncMunchBoxOptions };
