// MTB bug hunt L11 (2026-12-16): a plan not saved yet, kept in Saved before a loop or route opens over it.
R.push([/^Your earlier plan is kept in Saved as "(.+)"\.$/, (m, n) => `Votre plan précédent est gardé dans Enregistrés sous « ${n === "Earlier plan" ? "Plan précédent" : n} ».`]);
