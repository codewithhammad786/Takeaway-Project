// Branches currently taking online orders. Customers can only order from these, however they got to
// the site. To bring Stoke-on-Trent back, add 'Stoke-on-Trent' here AND to ENABLED_BRANCHES in
// public/js/auth.js (with two branches, the "choose your branch" page returns by itself).
const ENABLED_BRANCHES = ['Birmingham'];

// Returns a message for the customer if this branch can't take orders, otherwise null.
function branchProblem(branch) {
  if (ENABLED_BRANCHES.includes(branch)) return null;
  if (branch === 'Stoke-on-Trent') {
    return "We aren't taking online orders for Stoke-on-Trent at the moment. Please order from our Birmingham branch.";
  }
  return `Please choose a branch (${ENABLED_BRANCHES.join(' or ')})`;
}

module.exports = { ENABLED_BRANCHES, branchProblem };
