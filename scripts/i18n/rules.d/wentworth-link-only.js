  // Webcam card footer (webcams.js): whose camera it is, and whether the picture is shown here or only on their page.
  R.push([/^From (.+), shown from their own feed\.$/, "Source : $1, affiché à partir de son propre flux."]);
  R.push([/^From (.+), on their own page\.$/, "Source : $1, sur sa propre page."]);
