# Socialaize Resources Integration Plan

> **Purpose:** Adapt proven patterns from `~/projects/socialaize/main/` into PolicyAudit.
> **Approach:** Write fresh code informed by socialaize's patterns -- not copy-paste.
> **No dark mode.** Light-only to save time.

---

## Current State of PolicyAudit

```
src/
  assets/main.css           # Just `@import 'tailwindcss'` -- no tokens
  utils/                    # Does not exist yet
  components/               # Empty
  composables/useAudit.ts   # Core orchestration composable
  types/audit.ts            # TypeScript interfaces
  views/UploadView.vue      # File upload page
  views/ResultsView.vue     # Results dashboard page
  lib/keyword-filter.ts     # MiniSearch wrapper
```

**Already installed:** tailwindcss v4, @tailwindcss/vite, vue 3, zod, @anthropic-ai/sdk, minisearch, unpdf
**Not installed:** clsx, tailwind-merge, @vueuse/core, class-variance-authority, @iconify/vue

---

## Priority 1: `cn()` Class Merge Utility

### What It Does
Combines `clsx` (conditional class logic) with `tailwind-merge` (resolves Tailwind conflicts like `px-4 px-6` -> `px-6`). Every component will use this.

### Target File
`src/utils/cn.ts`

### Dependencies to Install
```bash
npm install clsx tailwind-merge
```

### What to Write

A single exported function `cn(...inputs: ClassValue[]): string` that pipes `clsx()` output through `twMerge()`.

- Import `clsx` and `ClassValue` type from `'clsx'`
- Import `twMerge` from `'tailwind-merge'`
- Export one function: `cn(...inputs: ClassValue[]) => twMerge(clsx(inputs))`
- No JSDoc needed -- it's self-explanatory at this scale

### Socialaize Reference
`~/projects/socialaize/main/src/utils/cn.ts`

### Usage Example
```typescript
// Resolves conflicts: px-4 loses to px-6
cn('px-4 rounded', 'px-6')  // => 'rounded px-6'

// Conditional classes
cn('base-class', isActive && 'bg-blue-500', props.class)
```

---

## Priority 2: Design System Color Tokens

### What It Does
Establishes a semantic color palette using OKLCH color space. Maps directly to PolicyAudit's status system:
- **Primary** (teal) = brand / UI accent
- **Success** (green) = "Met" status
- **Warning** (amber) = "Needs Review" status
- **Error** (red) = "Not Met" status
- **Gray** = text, borders, surfaces

### Target File
`src/assets/main.css` (extend the existing file)

### Dependencies
None -- pure CSS custom properties + Tailwind v4 `@theme` block.

### What to Write

#### Part A: CSS Custom Properties (`:root` block)

Define color scales as CSS variables using OKLCH values. Each scale needs shades 50 through 950 (11 steps). Only define these 5 scales:

**Primary (hue 200, teal):**
| Shade | Value |
|-------|-------|
| 50 | `oklch(95% 0.03 200)` |
| 100 | `oklch(90% 0.05 200)` |
| 200 | `oklch(80% 0.08 200)` |
| 300 | `oklch(70% 0.11 200)` |
| 400 | `oklch(60% 0.14 200)` |
| 500 | `oklch(50% 0.16 200)` |
| 600 | `oklch(45% 0.14 200)` |
| 700 | `oklch(35% 0.11 200)` |
| 800 | `oklch(25% 0.08 200)` |
| 900 | `oklch(15% 0.05 200)` |
| 950 | `oklch(10% 0.03 200)` |

**Success (hue 160, green):**
| Shade | Value |
|-------|-------|
| 50 | `oklch(98% 0.03 160)` |
| 100 | `oklch(95% 0.05 160)` |
| 200 | `oklch(90% 0.08 160)` |
| 300 | `oklch(82% 0.12 160)` |
| 400 | `oklch(72% 0.15 160)` |
| 500 | `oklch(65% 0.17 160)` |
| 600 | `oklch(58% 0.15 160)` |
| 700 | `oklch(50% 0.13 160)` |
| 800 | `oklch(42% 0.10 160)` |
| 900 | `oklch(35% 0.08 160)` |
| 950 | `oklch(22% 0.05 160)` |

**Warning (hue 85, amber):**
| Shade | Value |
|-------|-------|
| 50 | `oklch(99% 0.02 85)` |
| 100 | `oklch(97% 0.05 85)` |
| 200 | `oklch(93% 0.10 85)` |
| 300 | `oklch(88% 0.14 85)` |
| 400 | `oklch(82% 0.16 85)` |
| 500 | `oklch(75% 0.18 85)` |
| 600 | `oklch(68% 0.17 85)` |
| 700 | `oklch(58% 0.15 85)` |
| 800 | `oklch(48% 0.12 85)` |
| 900 | `oklch(42% 0.10 85)` |
| 950 | `oklch(30% 0.07 85)` |

**Error (hue 25, red):**
| Shade | Value |
|-------|-------|
| 50 | `oklch(98% 0.02 25)` |
| 100 | `oklch(96% 0.04 25)` |
| 200 | `oklch(92% 0.08 25)` |
| 300 | `oklch(85% 0.12 25)` |
| 400 | `oklch(75% 0.16 25)` |
| 500 | `oklch(62% 0.22 25)` |
| 600 | `oklch(55% 0.22 25)` |
| 700 | `oklch(48% 0.19 25)` |
| 800 | `oklch(42% 0.15 25)` |
| 900 | `oklch(38% 0.12 25)` |
| 950 | `oklch(25% 0.08 25)` |

**Gray (achromatic):**
| Shade | Value |
|-------|-------|
| 50 | `oklch(98% 0.00 0)` |
| 100 | `oklch(96% 0.00 0)` |
| 200 | `oklch(90% 0.00 0)` |
| 300 | `oklch(83% 0.00 0)` |
| 400 | `oklch(65% 0.00 0)` |
| 500 | `oklch(50% 0.00 0)` |
| 600 | `oklch(38% 0.00 0)` |
| 700 | `oklch(30% 0.00 0)` |
| 800 | `oklch(20% 0.00 0)` |
| 900 | `oklch(12% 0.00 0)` |
| 950 | `oklch(6% 0.00 0)` |

#### Part B: Semantic Tokens (same `:root` block)

Surface, text, and border aliases that reference the color scales:

```
--color-surface-primary: #ffffff
--color-surface-secondary: var(--color-gray-50)
--color-surface-tertiary: var(--color-gray-100)

--color-text-primary: var(--color-gray-900)
--color-text-secondary: var(--color-gray-600)
--color-text-tertiary: var(--color-gray-500)
--color-text-placeholder: var(--color-gray-400)

--color-border-primary: var(--color-gray-200)
--color-border-focus: var(--color-primary-500)
--color-border-error: var(--color-error-500)
--color-border-success: var(--color-success-500)
```

#### Part C: Tailwind v4 `@theme` Block

After the `:root` block, add a `@theme` block that maps the CSS variables into Tailwind's utility class system. This is required in Tailwind v4 -- it won't auto-discover `:root` variables.

Map each color variable like: `--color-primary-50: var(--color-primary-50);` (the `@theme` block re-exports them into Tailwind's namespace).

Only map the 5 color scales (primary, success, warning, error, gray). No need to map semantic tokens -- those are used directly via `var()` in components.

### Socialaize Reference
- Color definitions: `~/projects/socialaize/main/src/styles/design-system.css` (lines 1-200 for colors)
- Theme mapping: `~/projects/socialaize/main/src/styles/global.css` (lines 61-199 for `@theme` block)

### PolicyAudit Status Color Mapping
| Audit Status | Color Scale | Example Usage |
|-------------|-------------|---------------|
| Met | `success` | `bg-success-100 text-success-700 border-success-300` |
| Not Met | `error` | `bg-error-100 text-error-700 border-error-300` |
| Needs Review | `warning` | `bg-warning-100 text-warning-700 border-warning-300` |
| Processing/Active | `primary` | `bg-primary-500 text-white` |
| Neutral/Chrome | `gray` | `bg-gray-50 text-gray-700 border-gray-200` |

---

## Priority 3: Tailwind v4 Configuration Structure

### What It Does
Establishes the CSS file structure with proper layer ordering and the `@theme` block so Tailwind utility classes like `bg-primary-500` and `text-success-700` actually work.

### Target File
`src/assets/main.css` (same file as Priority 2 -- this is the structural wrapper)

### What to Write

The final `main.css` file should have this structure (in order):

```
1. @import "tailwindcss"
2. @theme { ... color mappings from Priority 2 Part C ... }
3. :root { ... color variable definitions from Priority 2 Parts A & B ... }
```

That's it. No `@layer` declaration needed (Tailwind v4 handles layers automatically for simple projects). No `@custom-variant` declarations (no dark mode). No custom breakpoints (standard sm/md/lg/xl are fine for this project). No `@plugin` imports (no typography plugin needed).

### Key Tailwind v4 Detail
In Tailwind v4, the `@theme` block MUST appear before any `:root` block or after the `@import "tailwindcss"`. The `@theme` block is what makes `bg-primary-500`, `text-error-700`, etc. available as utility classes. Without it, the CSS variables exist but Tailwind doesn't know about them.

### Socialaize Reference
- File structure pattern: `~/projects/socialaize/main/src/styles/global.css` (lines 1-5 for imports, lines 61-199 for `@theme`)
- Layer ordering: socialaize uses `@layer reset, theme, composition, utilities, components, overrides` but PolicyAudit doesn't need this complexity

---

## Optional Component A: StatusBadge (adapted from Badge.vue)

### What It Does
A small inline label showing audit status with color coding. Displays "Met", "Not Met", or "Needs Review" with appropriate background/text colors.

### Target File
`src/components/StatusBadge.vue`

### Dependencies to Install
None beyond Priority 1 (`cn.ts`). **Do NOT install** `class-variance-authority` or `@iconify/vue` -- overkill for 3 variants.

### What to Write

A minimal `<script setup lang="ts">` component with:

**Props:**
- `status`: `'met' | 'not_met' | 'needs_review'` (required)
- `confidence`: `number` (optional, 0-1, displays as percentage)

**Template:**
- Single `<span>` element
- Uses `cn()` for class merging
- Rounded pill shape: `inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium`

**Color logic (plain object map, not CVA):**
```typescript
const colorMap = {
  met: 'bg-success-100 text-success-700',
  not_met: 'bg-error-100 text-error-700',
  needs_review: 'bg-warning-100 text-warning-700',
} as const
```

**Display text mapping:**
```typescript
const labelMap = {
  met: 'Met',
  not_met: 'Not Met',
  needs_review: 'Needs Review',
} as const
```

**Confidence display:** If `confidence` prop is provided, show it after the label text as a percentage: `"Met 95%"`. Color the percentage based on thresholds:
- >= 0.90: `text-success-600`
- 0.70-0.89: `text-warning-600`
- < 0.70: `text-error-600`

**Keep it simple.** No icon support, no pulse animation, no positioning modes, no removable/interactive behavior. Socialaize's Badge.vue has 5 modes and 11 color variants -- we need exactly 3 colors and 1 mode.

### Socialaize Reference
- Full component: `~/projects/socialaize/main/src/components/vue/base/Badge.vue`
- Relevant patterns: CVA color variant definitions (adapt the color class strings, skip the CVA wrapper), the `inline-flex items-center rounded-full` base classes, font sizing

---

## Optional Component B: CollapsibleEvidence (adapted from CollapsibleSection.vue)

### What It Does
An expandable/collapsible section for showing evidence details inside each RequirementCard. Clicking "Evidence" header toggles the citation content open/closed.

### Target File
`src/components/CollapsibleEvidence.vue`

### Dependencies to Install
None. Uses only Vue's built-in `ref`, `computed`, `nextTick`.

### What to Write

A `<script setup lang="ts">` component with:

**Props:**
- `title`: `string` (default `'Evidence'`)
- `defaultOpen`: `boolean` (default `false`)

**Slots:**
- `default` -- the collapsible content

**Internal state:**
- `isOpen` ref (boolean, initialized from `defaultOpen`)
- `contentRef` template ref for the content wrapper
- `contentHeight` ref (string, `'0px'` when closed)

**Toggle mechanism (the key pattern from socialaize):**

The smooth expand/collapse works by measuring the content's `scrollHeight` and animating `max-height`:

1. Content wrapper has `overflow: hidden` and `transition: max-height 200ms ease-in-out`
2. When opening: set `max-height` to `contentRef.scrollHeight + 'px'`
3. When closing: set `max-height` to `'0px'`
4. Use `nextTick` after toggling `isOpen` to ensure DOM is ready for measurement

**Template structure:**
```
<div>                                    <!-- wrapper -->
  <button @click="toggle">              <!-- header row -->
    <svg chevron with rotate transform>  <!-- chevron icon -->
    <span>{{ title }}</span>             <!-- title text -->
  </button>
  <div ref="contentRef"                  <!-- content wrapper -->
    :style="{ maxHeight: contentHeight }"
    class="overflow-hidden transition-all duration-200 ease-in-out"
  >
    <div class="pb-3 pt-1">             <!-- inner padding -->
      <slot />
    </div>
  </div>
</div>
```

**Chevron icon:** Use an inline SVG chevron (no icon library needed). Rotate it with `transform rotate-90` when open:
```html
<svg class="h-4 w-4 transition-transform duration-200"
     :class="{ 'rotate-90': isOpen }"
     ...chevron-right path...>
```

**Styling:**
- Header button: `flex w-full items-center gap-2 rounded px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors`
- Content area: `text-sm text-gray-600`

### Socialaize Reference
- Full component: `~/projects/socialaize/main/src/components/vue/ai/debug/CollapsibleSection.vue`
- Relevant patterns: The `scrollHeight` measurement technique, the `overflow-hidden + max-height transition` approach, the `nextTick` timing for DOM measurement, the chevron rotation

### Why Not Just Use `v-show` or `<Transition>`
`v-show` gives no animation. Vue's `<Transition>` can't smoothly animate `height: auto`. The `max-height` approach with measured `scrollHeight` is the standard pattern for smooth height transitions. Socialaize uses this in CollapsibleSection, FaqItem, and TeamAccordion.

---

## Optional Component C: AuditProgressBar (adapted from ProgressBar.vue)

### What It Does
Shows audit processing progress: "24/64 requirements analyzed" with a smooth animated fill bar.

### Target File
`src/components/AuditProgressBar.vue`

### Dependencies to Install
```bash
npm install @vueuse/core
```
(Only needed for `useTransition` -- the smooth easing animation. Skip if you want to keep deps minimal and use plain CSS transitions instead.)

### What to Write

A `<script setup lang="ts">` component with:

**Props:**
- `completed`: `number` (required) -- how many requirements have been processed
- `total`: `number` (required) -- total requirement count
- `label`: `string` (optional, e.g. `'requirements analyzed'`)

**Computed values:**
- `percentage`: `computed(() => total > 0 ? Math.round((completed / total) * 100) : 0)`
- `isComplete`: `computed(() => completed >= total)`

**Animation approach (two options):**

*Option A -- with @vueuse/core (recommended, matches socialaize):*
- Use `useTransition(percentage, { duration: 400, transition: [0.4, 0, 0.2, 1] })` for smooth easing
- The animated value drives the bar width, so jumps from 37% to 50% (when a batch completes) ease smoothly instead of snapping

*Option B -- CSS-only (lighter):*
- Apply `transition: width 400ms cubic-bezier(0.4, 0, 0.2, 1)` to the fill bar
- Slightly less smooth but zero additional deps

**Template structure:**
```
<div>                                           <!-- wrapper -->
  <div class="flex justify-between text-sm">    <!-- label row -->
    <span>{{ completed }}/{{ total }} {{ label }}</span>
    <span>{{ percentage }}%</span>
  </div>
  <div class="mt-1.5 h-2.5 w-full rounded-full bg-gray-200">  <!-- track -->
    <div class="h-2.5 rounded-full transition-all duration-400"  <!-- fill -->
      :class="isComplete ? 'bg-success-500' : 'bg-primary-500'"
      :style="{ width: `${animatedPercentage}%` }"
    />
  </div>
</div>
```

**Color behavior:**
- During processing: `bg-primary-500` (teal fill)
- When complete (64/64): `bg-success-500` (green fill)
- Track background: `bg-gray-200`
- Label text: `text-gray-700` for counts, `text-gray-500` for percentage

**Do NOT implement from socialaize:**
- Indeterminate mode (not needed -- we always know total)
- Warning state at 90% (not applicable)
- Color variants prop (we only need primary -> success)
- Subtitle prop
- Unit prop

### Socialaize Reference
- Full component: `~/projects/socialaize/main/src/components/vue/display/ProgressBar.vue`
- Relevant patterns: `useTransition` from VueUse for smooth animation easing, the `h-2.5 rounded-full` bar sizing, the `bg-gray-200` track color, the `transition-all duration-*` approach

---

## Integration Order

Execute in this order since each step builds on the previous:

| Step | What | Depends On | Time |
|------|------|-----------|------|
| 1 | Install `clsx` + `tailwind-merge` | nothing | 30s |
| 2 | Create `src/utils/cn.ts` | step 1 | 1 min |
| 3 | Expand `src/assets/main.css` with `:root` colors + `@theme` block | nothing | 5 min |
| 4 | Verify colors work: add a test div with `bg-primary-500 text-white` | steps 2-3 | 1 min |
| 5 | (optional) Create `StatusBadge.vue` | steps 2-3 | 5 min |
| 6 | (optional) Create `CollapsibleEvidence.vue` | step 2 | 5 min |
| 7 | (optional) Install `@vueuse/core`, create `AuditProgressBar.vue` | steps 2-3 | 5 min |

**Total: ~8 min for priorities 1-3, ~23 min with all optionals.**

---

## What We Are NOT Bringing Over

| Socialaize Pattern | Why We Skip It |
|-------------------|----------------|
| CVA (class-variance-authority) | Only 3 status variants -- a plain object map is simpler |
| @iconify/vue | One chevron SVG doesn't justify a dependency |
| Reka UI | No dialogs/popovers needed |
| OKLCH accent colors (indigo, purple, pink, orange, cyan) | Not used in audit UI |
| Glass morphism utilities | Overkill for a take-home |
| Custom breakpoints (xs, mobile, tablet, desktop, ultrawide) | Standard sm/md/lg suffice |
| @layer ordering | Only needed for complex multi-file CSS architectures |
| Nanostores / BaseStore | No persistent state in PolicyAudit |
| Design system TypeScript constants | No programmatic design system access needed |
| Dark mode (`@custom-variant dark`, `[data-theme=dark]`) | Explicitly out of scope |
| Platform brand colors | Not applicable |
| Semantic surface/border tokens in @theme | Only need them as CSS vars, not as Tailwind utilities |
