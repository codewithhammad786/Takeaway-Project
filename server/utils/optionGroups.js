// Whether an option group applies to the variant the customer picked. Mirrors groupAppliesToVariant()
// in public/js/option-groups.js, so a group that is hidden in the pop-up is never required or priced
// on the server either.
function groupAppliesToVariant(group, variantLabel) {
  if (Array.isArray(group.onlyForVariants) && group.onlyForVariants.length) {
    return group.onlyForVariants.includes(variantLabel);
  }
  if (group.mealOnly && variantLabel === 'Single') return false;
  if (group.singleOnly && variantLabel === 'Meal') return false;
  return true;
}

module.exports = { groupAppliesToVariant };
