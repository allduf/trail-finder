  // Hunting report picked back up (2026-12-28): the Rules list's "kind: name" rows for the kinds of land named since
  // (a territorial park, a Quebec regional park, Saskatchewan's park types, settlement land, a land trust's preserve).
  R.push([/^(Territorial park|Regional park \(Quebec\)|Nature reserve|Recreation site|Historic park|Natural environment park|Recreation park|Wildlife park|Settlement land|Nature preserve \(conservation group\)): (.+)$/, function (m, k, n) { return tt(k) + " : " + n; }]);
  R.push([/^Ask first: (Settlement land|Nature preserve \(conservation group\))$/, function (m, k) { return tt("Ask first") + " : " + tt(k); }]);
