#!/usr/bin/env node
/**
 * Generates `tokens/brand.css` from `tokens/brand.json`.
 *
 * The CSS file has carried the header "Generated from tokens/brand.json" since
 * it was written, but nothing generated it — it was maintained by hand, which
 * is the failure mode this repo exists to prevent. A value could change in the
 * JSON and the CSS every other surface actually loads would quietly disagree.
 *
 *   node scripts/build-tokens.mjs          write tokens/brand.css
 *   node scripts/build-tokens.mjs --check  verify it is current, write nothing
 *
 * `--check` is what CI should run. It is the same guarantee `logos:check` gives
 * for the exported logos.
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = resolve(ROOT, "tokens/brand.json");
const TARGET = resolve(ROOT, "tokens/brand.css");
const CHECK = process.argv.includes("--check");

const t = JSON.parse(await readFile(SOURCE, "utf8"));
const L = [];
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** kebab a camelCase key: brandIcon -> brand-icon */
const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

L.push("/* RoleModel Software brand tokens. */");
L.push(`/* Generated from tokens/brand.json (v${t.$version}). Source of truth for brand values. */`);
L.push("");
L.push(":root {");

// ── colour ────────────────────────────────────────────────────────────────
for (const group of Object.keys(t.color).filter((k) => !k.startsWith("$"))) {
  L.push(`  /* Color — ${title(group)} */`);
  for (const [slug, v] of Object.entries(t.color[group])) {
    L.push(`  --rm-color-${slug}: ${v.value.toLowerCase()}; /* ${v.name} */`);
  }
  L.push("");
}

// ── typography ────────────────────────────────────────────────────────────
L.push("  /* Typography — Font family */");
for (const [slug, v] of Object.entries(t.typography.fontFamily)) {
  L.push(`  --rm-font-family-${slug}: "${v.value}";`);
}
L.push("");
for (const [slug, v] of Object.entries(t.typography.scale)) {
  L.push(`  /* Typography — Scale: ${slug} (${v.usage}) */`);
  L.push(`  --rm-font-size-${slug}: ${v.size};`);
  L.push(`  --rm-line-height-${slug}: ${v.lineHeight};`);
  L.push(`  --rm-letter-spacing-${slug}: ${v.letterSpacing};`);
  L.push("");
}

// ── motion ────────────────────────────────────────────────────────────────
// Durations and easings are named by role and behaviour, not by curve shape,
// so a component asks for `enter` and inherits the decision. The four motion
// principles in docs/content/prose/motion-principles are what these encode.
if (t.motion) {
  const m = t.motion;
  L.push("  /* Motion — Duration */");
  for (const [slug, v] of Object.entries(m.duration)) {
    L.push(`  --rm-duration-${slug}: ${v.value}; /* ${v.usage} */`);
  }
  L.push("");
  L.push("  /* Motion — Easing */");
  for (const [slug, v] of Object.entries(m.easing)) {
    L.push(`  --rm-ease-${slug}: ${v.value}; /* ${v.desc} */`);
  }
  L.push("");
  L.push("  /* Motion — Distance */");
  for (const [slug, v] of Object.entries(m.distance)) {
    L.push(`  --rm-distance-${slug}: ${v.value}; /* ${v.usage} */`);
  }
  L.push("");
  L.push("  /* Motion — Rhythm */");
  L.push(`  --rm-stagger: ${m.stagger.value}; /* ${m.stagger.usage} */`);
  L.push(`  --rm-scale-from: ${m.scaleFrom.value}; /* ${m.scaleFrom.usage} */`);
  L.push("");
}

// ── logo ──────────────────────────────────────────────────────────────────
for (const group of Object.keys(t.logo).filter((k) => !k.startsWith("$"))) {
  L.push(`  /* Logo — ${title(kebab(group).replace(/-/g, " "))} */`);
  for (const [slug, value] of Object.entries(t.logo[group])) {
    L.push(`  --rm-logo-${kebab(group)}-${kebab(slug)}: ${value};`);
  }
}

L.push("}");
const css = L.join("\n") + "\n";

// ── docs site config ──────────────────────────────────────────────────────
// The guidelines site used to carry its own copy of these values in
// docs/content/config. Two lists of the same numbers is exactly the drift this
// repo exists to prevent, so they are generated here from the same source.
// Prose stays hand-written — but a token with no prose file breaks the site
// build, so a missing one is seeded from the JSON and never overwritten.
import { mkdir, access } from "node:fs/promises";

const CONFIG = resolve(ROOT, "docs/content/config");
const PROSE = resolve(ROOT, "docs/content/prose/tokens");

const durationConfig = Object.entries(t.motion.duration).map(([slug, v]) => ({
  slug,
  cssVar: `--duration-${slug}`,
  value: v.value,
}));
const easingConfig = Object.entries(t.motion.easing).map(([slug, v]) => ({
  slug,
  cssVar: `--ease-${slug}`,
  value: v.value,
}));

const seeded = [];
async function seedProse(kind, slug, front) {
  const dir = resolve(PROSE, kind);
  const file = resolve(dir, `${slug}.md`);
  try {
    await access(file);
    return; // author's copy wins, always
  } catch {}
  await mkdir(dir, { recursive: true });
  await writeFile(file, front, "utf8");
  seeded.push(`${kind}/${slug}.md`);
}

if (!CHECK) {
  await writeFile(resolve(CONFIG, "duration-tokens.json"), JSON.stringify(durationConfig, null, 2) + "\n", "utf8");
  await writeFile(resolve(CONFIG, "easing-tokens.json"), JSON.stringify(easingConfig, null, 2) + "\n", "utf8");
  for (const [slug, v] of Object.entries(t.motion.duration)) {
    await seedProse("duration", slug, `---\nname: ${v.name}\nusage: "${v.usage}"\n---\n`);
  }
  for (const [slug, v] of Object.entries(t.motion.easing)) {
    await seedProse("easing", slug, `---\nname: ${v.name}\ndesc: "${v.desc}"\n---\n`);
  }
  if (seeded.length) console.log(`seeded prose: ${seeded.join(", ")}`);
}

// ── HyperFrames theme ─────────────────────────────────────────────────────
// css/academy-theme.css is a distributed artifact: a composition loads it and
// gets the brand. It uses unprefixed names (--color-primary, not
// --rm-color-*), so motion follows that convention there. brand.css keeps the
// --rm- prefix as the raw token layer; this is the mapping onto it.
const THEME = resolve(ROOT, "css/academy-theme.css");
const START = "  /* Motion — generated by scripts/build-tokens.mjs */";
const END = "  /* end motion */";

const themeMotion = [
  START,
  ...Object.entries(t.motion.duration).map(([k, v]) => `  --duration-${k}: ${v.value};`),
  "",
  ...Object.entries(t.motion.easing).map(([k, v]) => `  --ease-${k}: ${v.value};`),
  "",
  ...Object.entries(t.motion.distance).map(([k, v]) => `  --distance-${k}: ${v.value};`),
  `  --stagger: ${t.motion.stagger.value};`,
  `  --scale-from: ${t.motion.scaleFrom.value};`,
  END,
].join("\n");

let themeCss = await readFile(THEME, "utf8");
if (themeCss.includes(START)) {
  const a = themeCss.indexOf(START);
  const b = themeCss.indexOf(END) + END.length;
  themeCss = themeCss.slice(0, a) + themeMotion + themeCss.slice(b);
} else {
  const close = themeCss.lastIndexOf("}");
  themeCss = themeCss.slice(0, close).replace(/\s*$/, "\n\n") + themeMotion + "\n}\n";
}

if (CHECK) {
  const cur = await readFile(THEME, "utf8");
  if (cur !== themeCss) {
    console.error("css/academy-theme.css motion block is stale — run `node scripts/build-tokens.mjs`.");
    process.exit(1);
  }
} else {
  await writeFile(THEME, themeCss, "utf8");
}

// ── guidelines site tokens ────────────────────────────────────────────────
// docs/assets/tokens.css was a third hand-written copy of the motion values —
// after brand.json and docs/content/config. It is what the site actually
// renders with, so it is generated here too. The legacy --ease-out /
// --ease-in-out / --duration-* names are kept as aliases because 52 places in
// the site CSS still use them; renaming those is a separate, reviewable change.
const SITE = resolve(ROOT, "docs/assets/tokens.css");
const S_START = "  /* ============ Motion ============ */";
const S_END = "  /* ============ Intro (scroll-driven bento assembly) ============ */";

const siteMotion = [
  S_START,
  "  /* Generated by scripts/build-tokens.mjs from tokens/brand.json. */",
  ...Object.entries(t.motion.duration).map(([k, v]) => `  --duration-${k}: ${v.value};`),
  "",
  ...Object.entries(t.motion.easing).map(([k, v]) => `  --ease-${k}: ${v.value};`),
  "",
  ...Object.entries(t.motion.distance).map(([k, v]) => `  --distance-${k}: ${v.value};`),
  `  --stagger: ${t.motion.stagger.value};`,
  `  --scale-from: ${t.motion.scaleFrom.value};`,
  "",
  "  /* Legacy aliases — still used across the site CSS. */",
  "  --ease-out: var(--ease-enter);",
  "  --ease-in-out: var(--ease-move);",
  "",
  "  --spring: 400; /* stiffness */",
  "  --spring-damping: 30;",
  "",
].join("\n");

let siteCss = await readFile(SITE, "utf8");
const sa = siteCss.indexOf(S_START);
const sb = siteCss.indexOf(S_END);
if (sa === -1 || sb === -1) throw new Error("docs/assets/tokens.css: motion fence not found");
const nextSite = siteCss.slice(0, sa) + siteMotion + siteCss.slice(sb);

if (CHECK) {
  if (siteCss !== nextSite) {
    console.error("docs/assets/tokens.css motion block is stale — run `node scripts/build-tokens.mjs`.");
    process.exit(1);
  }
} else {
  await writeFile(SITE, nextSite, "utf8");
}

if (CHECK) {
  const current = await readFile(TARGET, "utf8").catch(() => "");
  if (current !== css) {
    console.error("tokens/brand.css is stale — run `node scripts/build-tokens.mjs`.");
    process.exit(1);
  }
  console.log("tokens/brand.css is up to date.");
} else {
  await writeFile(TARGET, css, "utf8");
  console.log(`wrote tokens/brand.css (${css.split("\n").length - 1} lines)`);
}
