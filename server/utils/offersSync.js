// One-off update of the "Today's Offers" (Buy One Get One Free) items on the LIVE database.
//
// `npm run seed` wipes the whole menu, including photos uploaded from the admin panel, so it can't be
// used on the live site. Instead, the first time the server starts after this change it:
//   - updates the existing offers (price, description, size/meal upgrades, option groups), matched by
//     name, keeping each item's photo, availability and everything else, and
//   - adds the new offers that don't exist yet, borrowing the photo of the matching regular menu item.
// It then records that it has run, so later restarts never touch the offers again — any price or
// description change made from the admin panel afterwards is kept. To roll out another change like
// this, add a new batch to BATCHES.
const mongoose = require('mongoose');
const MenuItem = require('../models/MenuItem');
const seedItems = require('../seed/seedData');

const CATEGORY = "Today's Offers";

// Each batch runs once (recorded under its key). To roll out more offers later, add a NEW batch
// instead of editing an old one, so offers already updated are not touched again.
const BATCHES = [
  {
    key: 'todays-offers-bogof-upgrades-1',
    names: [
      '2 x Zinger Burger',
      '2 x Cheeseburger',
      '2 x Lamb Donner',
      '2 x Chicken Donner',
      '2 x Margherita',
      '2 x Meat Feast',
      '2 x Loaded Pepperoni',
      '2 x Tandoori Twist',
      '2 x Calzone',
      '2 x Milkshakes',
    ],
  },
  {
    // Corrected pizza prices: the deal is two 8" pizzas (£10.49); 12" £16.99, 16" £20.99, 20" £28.99.
    key: 'todays-offers-pizza-sizes-1',
    names: ['2 x Margherita', '2 x Meat Feast', '2 x Loaded Pepperoni', '2 x Tandoori Twist'],
  },
  {
    key: 'todays-offers-wraps-1',
    names: ['2 x Chicken Donner Wrap', '2 x Lamb Donner Wrap', '2 x Donner Combo Wrap', '2 x Peri Peri Chicken Wrap', '2 x Vegie Wrap'],
  },
];

// New offers copy the photo of this regular menu item (when it has one).
const PHOTO_FROM = {
  '2 x Meat Feast': 'Meat Feast',
  '2 x Loaded Pepperoni': 'Loaded Pepperoni',
  '2 x Tandoori Twist': 'Tandoori Twist',
  '2 x Calzone': 'Calzone',
  '2 x Milkshakes': 'Biscoff Milkshake',
  '2 x Chicken Donner Wrap': 'Chicken Donner Wrap',
  '2 x Lamb Donner Wrap': 'Lamb Donner Wrap',
  '2 x Donner Combo Wrap': 'Donner Combo Wrap',
  '2 x Peri Peri Chicken Wrap': 'Peri Peri Chicken Wrap',
  '2 x Vegie Wrap': 'Vegie Wrap',
};

function defaultStore() {
  const coll = mongoose.connection.db.collection('migrations');
  return {
    has: async (key) => !!(await coll.findOne({ key })),
    mark: async (key) => coll.updateOne({ key }, { $set: { key, ranAt: new Date() } }, { upsert: true }),
  };
}

async function syncTodaysOffers({ model = MenuItem, store = defaultStore(), items = seedItems } = {}) {
  let updated = 0;
  let created = 0;
  let batchesRun = 0;

  for (const batch of BATCHES) {
    if (await store.has(batch.key)) continue;

    for (const name of batch.names) {
      const seed = items.find((i) => i.name === name && i.category === CATEGORY);
      if (!seed) continue;

      const live = await model.findOne({ name, category: CATEGORY });
      if (live) {
        const set = { description: seed.description, variants: seed.variants };
        if (seed.optionGroups) set.optionGroups = seed.optionGroups;
        if (seed.customization) set.customization = seed.customization;
        await model.updateOne({ _id: live._id }, { $set: set });
        updated += 1;
      } else {
        let image = seed.image;
        if (PHOTO_FROM[name]) {
          const base = await model.findOne({ name: PHOTO_FROM[name] });
          if (base && base.image) image = base.image;
        }
        await model.create({ ...seed, image });
        created += 1;
      }
    }

    await store.mark(batch.key);
    batchesRun += 1;
  }

  if (batchesRun) console.log(`Menu: Today's Offers updated (${updated} changed, ${created} added).`);
  return { skipped: batchesRun === 0, updated, created };
}

module.exports = { syncTodaysOffers, BATCHES };
