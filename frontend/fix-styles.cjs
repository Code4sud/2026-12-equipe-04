// Fix-styles : migration déterministe des littéraux de style vers les jetons.
// - fichier .css : padding*/margin*/gap*/inset* + border-radius
// - fichier .tsx : styles en ligne (camelCase)
// Règle : exact → jeton (--space-1 4px ... --space-12 48px, --r-ctl 6px,
// --r-card 12px, --r-pill 999px). Valeurs hors échelle 3/5/7/9 px → cran le
// plus proche accessible par un jeton (4/4/8/8). Le reste est conservé tel quel.
const fs = require("fs");
const path = require("path");

const SPACE = {
  2: "var(--space-1)",
  3: "var(--space-1)",
  4: "var(--space-1)",
  5: "var(--space-1)",
  7: "var(--space-2)",
  8: "var(--space-2)",
  9: "var(--space-2)",
  12: "var(--space-3)",
  16: "var(--space-4)",
  24: "var(--space-6)",
  32: "var(--space-8)",
  48: "var(--space-12)",
};
const RADIUS = {
  6: "var(--r-ctl)",
  12: "var(--r-card)",
  999: "var(--r-pill)",
};

function mapSpace(value) {
  return value.replace(/(\d+)px\b/g, (m, n) => {
    const v = Number(n);
    return SPACE[v] ? SPACE[v] : m;
  });
}
function mapRadius(value) {
  return value.replace(/(\d+)px\b/g, (m, n) => {
    const v = Number(n);
    return RADIUS[v] ? RADIUS[v] : m;
  });
}

function fixCss(source) {
  return source
    .replace(
      /(\b(?:padding|margin|gap|inset)(?:-(?:top|right|bottom|left))?)(\s*:\s*)([^;}]+)/g,
      (all, prop, sep, value) => prop + sep + mapSpace(value),
    )
    .replace(
      /(\bborder-radius)(\s*:\s*)([^;}]+)/g,
      (all, prop, sep, value) => prop + sep + mapRadius(value),
    );
}

function fixTsx(source) {
  return source.replace(
    /(\b(?:padding|margin|gap)(?:Top|Right|Bottom|Left)?)(\s*[:=]\s*)("|')(\d+)px\3/g,
    (all, prop, sep, quote, n) => {
      const v = Number(n);
      return SPACE[v] ? `${prop}${sep}${quote}${SPACE[v]}${quote}` : all;
    },
  );
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(css|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk("src", []);
for (const file of files) {
  const avant = fs.readFileSync(file, "utf8");
  const apres = /\.css$/.test(file) ? fixCss(avant) : fixTsx(avant);
  if (apres !== avant) {
    fs.writeFileSync(file, apres);
    process.stdout.write("migré : " + file + "\n");
  }
}
process.stdout.write("terminé : " + files.length + " fichiers examinés\n");
