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

const ROOT = resolve(import.meta.dirname, "..");
const SOURCE = resolve(ROOT, "tokens/brand.json");
const TARGET = resolve(ROOT, "tokens/brand.css");
const CHECK = process.argv.includes("--check");

const t = JSON.parse(await readFile(SOURCE, "utf-8"));
const L = [];
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** kebab a camelCase key: brandIcon -> brand-icon */
const kebab = (s) => s.replaceAll(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

L.push(
  "/* RoleModel Software brand tokens. */",
  `/* Generated from tokens/brand.json (v${t.$version}). Source of truth for brand values. */`,
  "",
  ":root {"
);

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
  L.push(
    `  /* Typography — Scale: ${slug} (${v.usage}) */`,
    `  --rm-font-size-${slug}: ${v.size};`,
    `  --rm-line-height-${slug}: ${v.lineHeight};`,
    `  --rm-letter-spacing-${slug}: ${v.letterSpacing};`
  , "");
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
  L.push("", "  /* Motion — Easing */");
  for (const [slug, v] of Object.entries(m.easing)) {
    L.push(`  --rm-ease-${slug}: ${v.value}; /* ${v.desc} */`);
  }
  L.push("", "  /* Motion — Distance */");
  for (const [slug, v] of Object.entries(m.distance)) {
    L.push(`  --rm-distance-${slug}: ${v.value}; /* ${v.usage} */`);
  }
  L.push(
    "",
    "  /* Motion — Rhythm */",
    `  --rm-stagger: ${m.stagger.value}; /* ${m.stagger.usage} */`,
    `  --rm-scale-from: ${m.scaleFrom.value}; /* ${m.scaleFrom.usage} */`
  , "");
}

// ── logo ──────────────────────────────────────────────────────────────────
for (const group of Object.keys(t.logo).filter((k) => !k.startsWith("$"))) {
  L.push(`  /* Logo — ${title(kebab(group).replaceAll("-", " "))} */`);
  for (const [slug, value] of Object.entries(t.logo[group])) {
    L.push(`  --rm-logo-${kebab(group)}-${kebab(slug)}: ${value};`);
  }
}

L.push("}");
const css = `${L.join("\n")}\n`;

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
  cssVar: `--duration-${slug}`,
  slug,
  value: v.value,
}));
const easingConfig = Object.entries(t.motion.easing).map(([slug, v]) => ({
  cssVar: `--ease-${slug}`,
  slug,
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
  await writeFile(file, front, "utf-8");
  seeded.push(`${kind}/${slug}.md`);
}

if (!CHECK) {
  await writeFile(
    resolve(CONFIG, "duration-tokens.json"),
    `${JSON.stringify(durationConfig, null, 2)}\n`,
    "utf-8"
  );
  await writeFile(
    resolve(CONFIG, "easing-tokens.json"),
    `${JSON.stringify(easingConfig, null, 2)}\n`,
    "utf-8"
  );
  for (const [slug, v] of Object.entries(t.motion.duration)) {
    await seedProse(
      "duration",
      slug,
      `---\nname: ${v.name}\nusage: "${v.usage}"\n---\n`
    );
  }
  for (const [slug, v] of Object.entries(t.motion.easing)) {
    await seedProse(
      "easing",
      slug,
      `---\nname: ${v.name}\ndesc: "${v.desc}"\n---\n`
    );
  }
  if (seeded.length) {
    console.log(`seeded prose: ${seeded.join(", ")}`);
  }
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
  ...Object.entries(t.motion.duration).map(
    ([k, v]) => `  --duration-${k}: ${v.value};`
  ),
  "",
  ...Object.entries(t.motion.easing).map(
    ([k, v]) => `  --ease-${k}: ${v.value};`
  ),
  "",
  ...Object.entries(t.motion.distance).map(
    ([k, v]) => `  --distance-${k}: ${v.value};`
  ),
  `  --stagger: ${t.motion.stagger.value};`,
  `  --scale-from: ${t.motion.scaleFrom.value};`,
  END,
].join("\n");

let themeCss = await readFile(THEME, "utf-8");
if (themeCss.includes(START)) {
  const a = themeCss.indexOf(START);
  const b = themeCss.indexOf(END) + END.length;
  themeCss = themeCss.slice(0, a) + themeMotion + themeCss.slice(b);
} else {
  const close = themeCss.lastIndexOf("}");
  themeCss = `${themeCss.slice(0, close).replace(/\s*$/, "\n\n") + themeMotion}\n}\n`;
}

if (CHECK) {
  const cur = await readFile(THEME, "utf-8");
  if (cur !== themeCss) {
    console.error(
      "css/academy-theme.css motion block is stale — run `node scripts/build-tokens.mjs`."
    );
    process.exit(1);
  }
} else {
  await writeFile(THEME, themeCss, "utf-8");
}

// ── guidelines site tokens ────────────────────────────────────────────────
// docs/assets/tokens.css was a third hand-written copy of the motion values —
// after brand.json and docs/content/config. It is what the site actually
// renders with, so it is generated here too. The legacy --ease-out /
// --ease-in-out / --duration-* names are kept as aliases because 52 places in
// the site CSS still use them; renaming those is a separate, reviewable change.
const SITE = resolve(ROOT, "docs/assets/tokens.css");
const S_START = "  /* ============ Motion ============ */";
const S_END =
  "  /* ============ Intro (scroll-driven bento assembly) ============ */";

const siteMotion = [
  S_START,
  "  /* Generated by scripts/build-tokens.mjs from tokens/brand.json. */",
  ...Object.entries(t.motion.duration).map(
    ([k, v]) => `  --duration-${k}: ${v.value};`
  ),
  "",
  ...Object.entries(t.motion.easing).map(
    ([k, v]) => `  --ease-${k}: ${v.value};`
  ),
  "",
  ...Object.entries(t.motion.distance).map(
    ([k, v]) => `  --distance-${k}: ${v.value};`
  ),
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

const siteCss = await readFile(SITE, "utf-8");
const sa = siteCss.indexOf(S_START);
const sb = siteCss.indexOf(S_END);
if (sa === -1 || sb === -1) {
  throw new Error("docs/assets/tokens.css: motion fence not found");
}
const nextSite = siteCss.slice(0, sa) + siteMotion + siteCss.slice(sb);

if (CHECK) {
  if (siteCss !== nextSite) {
    console.error(
      "docs/assets/tokens.css motion block is stale — run `node scripts/build-tokens.mjs`."
    );
    process.exit(1);
  }
} else {
  await writeFile(SITE, nextSite, "utf-8");
}

// ── design.md for HyperFrames ─────────────────────────────────────────────
// The HyperFrames skill in Standard reads `design.md` from a video project as
// "the source of truth for brand colors, fonts, and constraints" and is told to
// use its exact values rather than invent any. So the brand publishes one, and a
// video project copies it in. That is the hook that already exists; writing a
// parallel brand skill instead would just be a second place to disagree.
const DESIGN = resolve(ROOT, "dist/design.md");
const row = (o, f) =>
  Object.entries(o)
    .map(([k, v]) => f(k, v))
    .join("\n");

const designMd = `<!-- GENERATED by scripts/build-tokens.mjs from tokens/brand.json. Do not hand-edit. -->
# RoleModel — design.md

Brand values for a HyperFrames composition. Copy this file into the video
project root; the HyperFrames skill reads it before choosing anything.

**Use these exact values. Do not invent a colour or substitute a font.**

## Colour

${Object.keys(t.color)
  .filter((k) => !k.startsWith("$"))
  .map(
    (g) =>
      `### ${g}\n${row(t.color[g], (k, v) => `- \`${v.value}\` — ${v.name}`)}`
  )
  .join("\n\n")}

Primary green is \`#00b871\`; \`#293747\` is the dark surface.

## Type

${row(t.typography.fontFamily, (k, v) => `- **${k}** — ${v.value}`)}

Monospace is a semantic signal: this text came from a machine.

## Motion

Named by role and behaviour. Pick by what the element is doing.

### Duration
${row(t.motion.duration, (k, v) => `- \`--duration-${k}\` **${v.value}** — ${v.usage}`)}

### Easing
${row(t.motion.easing, (k, v) => `- \`--ease-${k}\` \`${v.value}\` — ${v.desc}`)}

### Travel and rhythm
${row(t.motion.distance, (k, v) => `- \`--distance-${k}\` **${v.value}** — ${v.usage}`)}
- \`--stagger\` **${t.motion.stagger.value}** — ${t.motion.stagger.usage}
- \`--scale-from\` **${t.motion.scaleFrom.value}** — ${t.motion.scaleFrom.usage}

A thing arriving is \`--duration-base\` + \`--ease-enter\`. The same thing
dismissed is \`--duration-fast\` + \`--ease-exit\` — leaving is always quicker
than arriving.

### Principles
1. **Intentional, not ambient.** Animation directs attention, confirms an action, or shows system state. If it does none of those, it does not ship.
2. **Fast starts, soft landings.** \`--ease-enter\` is the default. Linear motion feels mechanical.
3. **One thing at a time.** A single element, or a coherent group in sequence using \`--stagger\`.
4. **Reduced motion is first-class.** Every animation degrades to an instant, legible state.

## Constraints

- **No radial gradients, anywhere.** The brand is linear — direction, not blobs.
- **No frame wipes.** Specifically: do not draw a white or light-lined frame,
  border, or box that sweeps across as a scene transition. It reads as a stock
  template flourish rather than as us, and it fails principle 1 \u2014 it directs
  attention at nothing. Transition by cutting, or by revealing the incoming
  content on \`--ease-enter\`. Nothing draws a box around the frame.
- **No decorative rules, underlines, or dividers.** Do not underline a heading,
  put a keyline between sections, or draw a border around a card, stat, quote,
  or lower third. These get reached for to signal structure and signal only that
  something was added; they fail principle 1 the same way a frame wipe does.
  Separation comes from space, weight, and ground. The single sanctioned rule in
  the system is the short brand bar under a title, and the title component draws
  it — never add a second one by hand.
- **An edge is a solid border, not a fade.** This governs how a necessary edge is
  drawn; it is not licence to add one. If nothing would be ambiguous without the
  edge, there is no edge.
- **Orange is an accent only** — never a background.
- **Keep the accent rare** — action and state only.
- **No ornament.** If an element does not carry information or direct attention, remove it.

## Theme

\`\`\`html
<link rel="stylesheet" href="rolemodel-brand/css/academy-theme.css">
<body data-theme="academy">
\`\`\`

Loading the theme gives you every token above as a CSS custom property.
`;

if (CHECK) {
  const cur = await readFile(DESIGN, "utf-8").catch(() => "");
  if (cur !== designMd) {
    console.error(
      "dist/design.md is stale — run `node scripts/build-tokens.mjs`."
    );
    process.exit(1);
  }
} else {
  await mkdir(resolve(ROOT, "dist"), { recursive: true });
  await writeFile(DESIGN, designMd, "utf-8");
}

if (CHECK) {
  const current = await readFile(TARGET, "utf-8").catch(() => "");
  if (current !== css) {
    console.error(
      "tokens/brand.css is stale — run `node scripts/build-tokens.mjs`."
    );
    process.exit(1);
  }
  console.log("tokens/brand.css is up to date.");
} else {
  await writeFile(TARGET, css, "utf-8");
  console.log(`wrote tokens/brand.css (${css.split("\n").length - 1} lines)`);
}
