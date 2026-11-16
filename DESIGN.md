# 📜 Paper Design System (Parchment & Ink)

A design guide for crafting warm, tactile, and human web interfaces inspired by physical stationery, notebook journals, recycled crafts, and editorial printing.

---

## 1. Core Philosophy

* **Tactile Warmth:** Web elements should feel tangible, as if crafted from cotton pulp, kraft cardboard, or pressed stationery.
* **Organic Imperfection:** Avoid mechanical rigidity. Incorporate subtle rotation offsets ($1^\circ - 3^\circ$), torn paper clip-paths, washi tape accents, and rubber stamp motifs.
* **Depth Through Layering:** Recreate physical stacks using layered paper shadows, curled edges, and translucency rather than harsh neon glows or flat material shapes.
* **Typographic Craft:** Prioritize classic serif headers, clean sans body text, and expressive handwritten or typewriter accents to evoke notebooks and literary press.

---

## 2. Color Palette

### Base Surfaces (Paper Stock)
| Token Name | Hex Code | Purpose |
| :--- | :--- | :--- |
| `paper-cream` | `#FDFBF7` | Primary page & sheet background (Cotton Ivory) |
| `paper-kraft` | `#EFE6D5` | Secondary card surface (Recycled Pulp) |
| `paper-cardboard` | `#D9CBB3` | Heavy stock, folders, dark elements |
| `paper-yellow` | `#FEF3C7` | Sticky note accent surface |
| `paper-pink` | `#FCE7F3` | Sticky note pink accent |
| `paper-mint` | `#D1FAE5` | Sticky note green accent |

### Inks & Markings
| Token Name | Hex Code | Purpose |
| :--- | :--- | :--- |
| `ink-charcoal` | `#2D2A26` | Primary body text (Faded Black Fountain Ink) |
| `ink-sepia` | `#5C4A3E` | Subheaders, captions, vintage ink |
| `ink-blue` | `#1E3A8A` | Ballpoint pen accents & links |
| `stamp-red` | `#B91C1C` | Rubber stamp, urgency tags, margin rule lines |
| `rule-blue` | `#CBD5E1` | Notebook ruled lines |

---

## 3. Typography Hierarchy

```
Primary Serif    : 'Playfair Display' / 'Lora' / 'Merriweather'
Sans-Serif Body  : 'Inter' / 'EB Garamond' / system-ui
Handwritten Accent: 'Caveat' / 'Patrick Hand'
Typewriter Code  : 'Special Elite' / 'Courier Prime'
```

### Type Scales
* **Display Titles:** `$3.25\text{rem}$`, Serif, Semi-bold, `leading-tight`, optional $-1^\circ$ rotation.
* **H1 / Page Titles:** `$2.25\text{rem}$`, Serif, Bold, `ink-charcoal`.
* **H2 / Section Headers:** `$1.50\text{rem}$`, Serif with underline ink effect or hand-drawn highlight.
* **Body Text:** `$1.00\text{rem}$` to `$1.125\text{rem}$`, `line-height: 1.7`, `ink-charcoal`.
* **Margin Notes & Tags:** `$0.90\text{rem}$`, Handwritten font (`Caveat`), tilted `$3^\circ$`, ink-blue.

---

## 4. Textures, Shadows & Borders

### Paper Texture Overlay (SVG Noise)
Apply a semi-transparent noise SVG layer (`opacity: 0.04`) across all surfaces to eliminate sterile digital smoothness:
```css
.paper-texture {
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.05'/%3E%3C/svg%3E");
}
```

### Tactile Drop Shadows
Physical paper casts soft, multi-layered shadows:
* **Flat Sheet on Desk:** `box-shadow: 2px 4px 12px rgba(45, 42, 38, 0.08), 0px 1px 3px rgba(45, 42, 38, 0.04);`
* **Floating Card / Lifted Note:** `box-shadow: 6px 14px 24px rgba(45, 42, 38, 0.12), 0px 2px 6px rgba(45, 42, 38, 0.06);`
* **Curled Paper Corner:** Custom pseudo-element with skewed radial shadow underneath the bottom-right corner.

### Torn Edges (CSS Clip Path)
For ripped sheets and receipts:
```css
.torn-bottom {
  clip-path: polygon(
    0% 0%, 100% 0%, 100% calc(100% - 8px),
    98% 100%, 95% 93%, 92% 98%, 88% 92%, 85% 99%,
    80% 93%, 75% 98%, 70% 92%, 65% 99%, 60% 93%,
    55% 98%, 50% 92%, 45% 99%, 40% 93%, 35% 98%,
    30% 92%, 25% 99%, 20% 93%, 15% 98%, 10% 92%,
    5% 99%, 0% 93%
  );
}
```

---

## 5. Signature Components

### 1. Washi Tape Strip
Semi-translucent matte tape anchor used to "fix" cards or sticky notes to the background.
* Semi-transparent parchment tone (`rgba(245, 240, 225, 0.75)`).
* Jagged vertical ends via `border-left: 2px dashed` or subtle serrated clips.
* Rotated slightly against the attached card.

### 2. Notebook Ruled Page
* Red vertical margin line: `border-left: 2px solid #F87171` at `2.5rem` offset.
* Light blue horizontal ruling lines (`linear-gradient(#CBD5E1 1px, transparent 1px)` at `2rem` line spacing).
* Left binder punch-hole cutouts (3-hole or spiral rings).

### 3. Pressed Ink Stamp
* Distressed border (`3px solid #B91C1C` with `border-radius: 4px`).
* All-caps monospace or serif text, rotated $-6^\circ$ to $-12^\circ$.
* Slightly transparent (`opacity: 0.85`) with SVG noise filter or mask to mimic rubber stamp pressure.

---

## 6. Micro-Interactions & Physics

* **Hover Lift:** Cards lift slightly (`transform: translateY(-4px) rotate(0.5deg) scale(1.01)`).
* **Click/Press Down:** Element flattens into the page (`transform: translateY(1px) scale(0.995)`).
* **Paper Crease / Bookmark:** Interactive page corner flip on hover.
* **Audio Feedback (Optional):** Soft crisp paper rustle on modal open; rubber stamp "thud" when applying actions.

---

## 7. Accessibility Considerations

* Ensure high text contrast ratio ($\ge 4.5:1$) between charcoal/sepia ink and ivory backgrounds.
* Maintain clear focus outlines with ink-blue double borders or dashed pen stroke styles.
* Provide reduced motion support to disable card tilts for users sensitive to motion.