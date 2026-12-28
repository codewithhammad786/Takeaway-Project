const MenuItem = require('../models/MenuItem');
const { groupAppliesToVariant } = require('./optionGroups');

const ONLINE_DISCOUNT_RATE = 0.15;

class OrderValidationError extends Error {}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// Resolves the real price to charge for a variant — the Stoke-on-Trent branch can have its own
// override price per variant label (dbItem.stokeVariants); Birmingham (and any variant Stoke
// hasn't overridden) just uses the item's normal price.
function resolveVariantPrice(dbItem, variant, branch) {
  if (branch !== 'Stoke-on-Trent' || !dbItem.stokeVariants || !dbItem.stokeVariants.length) {
    return variant.price;
  }
  const override = dbItem.stokeVariants.find((v) => v.label === variant.label);
  return override ? override.price : variant.price;
}

async function buildOrderItems(items, branch) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new OrderValidationError('Cart is empty');
  }

  const menuItemIds = items.map((i) => i.menuItemId);
  const dbItems = await MenuItem.find({ _id: { $in: menuItemIds }, available: true });
  const dbItemsById = new Map(dbItems.map((i) => [i._id.toString(), i]));

  const orderItems = [];
  for (const cartItem of items) {
    const dbItem = dbItemsById.get(cartItem.menuItemId);
    const quantity = Number(cartItem.quantity);

    if (!dbItem) {
      throw new OrderValidationError(`Menu item unavailable: ${cartItem.menuItemId}`);
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new OrderValidationError(`Invalid quantity for ${dbItem.name}`);
    }

    const variant = dbItem.variants.find((v) => v.label === cartItem.variantLabel);
    if (!variant) {
      throw new OrderValidationError(`Invalid option selected for ${dbItem.name}`);
    }

    let selectedOptions = [];
    let selectedGroups = [];
    let price = resolveVariantPrice(dbItem, variant, branch);

    if (dbItem.optionGroups && dbItem.optionGroups.length) {
      const requested = Array.isArray(cartItem.selectedOptions) ? cartItem.selectedOptions : [];
      // Newer carts say which group each choice belongs to (needed when two groups offer the same
      // choices, e.g. "Burger 1" / "Burger 2"). Older carts and re-orders only have the flat list, so
      // fall back to filling the groups in order from it.
      const requestedGroups = Array.isArray(cartItem.selectedGroups) && cartItem.selectedGroups.length ? cartItem.selectedGroups : null;
      const pool = [...requested];
      const applicableGroups = dbItem.optionGroups.filter((g) => groupAppliesToVariant(g, variant.label));

      for (const group of applicableGroups) {
        const priceByLabel = new Map(group.choices.map((c) => [c.label, c.price || 0]));
        let selectedForGroup;

        if (requestedGroups) {
          const entry = requestedGroups.find((g) => g && g.label === group.label);
          const choices = entry && Array.isArray(entry.choices) ? entry.choices : [];
          selectedForGroup = choices.filter((opt) => priceByLabel.has(opt));
        } else {
          selectedForGroup = [];
          for (let i = 0; i < pool.length && selectedForGroup.length < group.max; ) {
            if (priceByLabel.has(pool[i])) selectedForGroup.push(...pool.splice(i, 1));
            else i += 1;
          }
        }

        if (selectedForGroup.length > group.max) {
          throw new OrderValidationError(`${dbItem.name}: choose at most ${group.max} for "${group.label}"`);
        }
        if (group.required && selectedForGroup.length === 0) {
          throw new OrderValidationError(`${dbItem.name}: "${group.label}" is required`);
        }

        for (const label of selectedForGroup) {
          price += priceByLabel.get(label);
          selectedOptions.push(label);
        }
        if (selectedForGroup.length) {
          selectedGroups.push({ label: group.label, choices: selectedForGroup });
        }
      }

      // Anything left over matched a group that was already full.
      if (!requestedGroups) {
        const extra = pool.find((opt) => applicableGroups.some((g) => g.choices.some((c) => c.label === opt)));
        if (extra !== undefined) {
          const group = [...applicableGroups].reverse().find((g) => g.choices.some((c) => c.label === extra));
          throw new OrderValidationError(`${dbItem.name}: choose at most ${group.max} for "${group.label}"`);
        }
      }
      price = round2(price);
    } else if (dbItem.customization) {
      const requestedRemoved = Array.isArray(cartItem.removedToppings) ? cartItem.removedToppings : [];
      const requestedAdded = Array.isArray(cartItem.addedToppings) ? cartItem.addedToppings : [];

      const removedToppings = requestedRemoved.filter((t) => dbItem.customization.defaultToppings.includes(t));
      const addedToppings = requestedAdded.filter((t) => dbItem.customization.availableToppings.includes(t));

      price = round2(price + addedToppings.length * dbItem.customization.extraToppingPrice);
      selectedOptions = [
        ...removedToppings.map((t) => `No ${t}`),
        ...addedToppings.map((t) => `Extra ${t} (+£${dbItem.customization.extraToppingPrice.toFixed(2)})`),
      ];
    }

    orderItems.push({
      menuItem: dbItem._id,
      name: dbItem.name,
      variantLabel: variant.label,
      price,
      quantity,
      selectedOptions,
      selectedGroups,
    });
  }

  return orderItems;
}

// deliveryFee is resolved by the caller (see server/utils/distance.js) from the customer's
// distance to the branch, rather than a flat site-wide fee — pass 0 for Pickup orders.
function computeTotals(orderItems, orderType, deliveryFee = 0) {
  const subtotal = round2(orderItems.reduce((sum, i) => sum + i.price * i.quantity, 0));
  const discount = round2(subtotal * ONLINE_DISCOUNT_RATE);
  const resolvedDeliveryFee = orderType === 'Delivery' ? round2(deliveryFee) : 0;
  const total = round2(subtotal - discount + resolvedDeliveryFee);
  return { subtotal, discount, deliveryFee: resolvedDeliveryFee, total };
}

module.exports = {
  buildOrderItems,
  computeTotals,
  OrderValidationError,
  ONLINE_DISCOUNT_RATE,
};
