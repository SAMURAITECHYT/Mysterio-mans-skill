# Healthcare rules

A calm, clear clinical look for medical explainers, public health, biotech, digital health, and wellness education. Every graphic should feel trustworthy, readable at a glance, and unhurried.

Source of truth: `theme.json` for colours and fonts, `kit.js` for cards, shadows, semantic badges, and motion. Pieces read colour roles from `C` (`C.teal`, `C.blue`, `C.emerald`, `C.amber`, `C.coral`), never hard-coded hex values for roles the kit defines.

## Look
- Soft clinical white cards (`#FFFFFF`) over calm mist backgrounds (`#F7FAFC`) or talking-head footage, with subtle rounded corners and gentle shadows.
- Colour is semantic: **teal** (`C.teal`) for primary clinical info, **blue** (`C.blue`) for diagnostics/data, **emerald** (`C.emerald`) for normal/healthy ranges, **amber** (`C.amber`) for monitor/caution, and **coral** (`C.coral`) only for red-flag alerts.
- Inter for headings and body text, JetBrains Mono for lab values, units, and vital figures (`tabular-nums`).
- Motion is calm and precise: soft vertical lift, smooth ease-out settles, and gentle SVG stroke drawing for ECG/ring traces. No shakes, glitches, or harsh flashes.

## Where things sit
- **Card above, speaker below.** Default overlay cards sit inside the safe top area (y 220–680) above the speaker, keeping the face unobstructed.
- **Full-frame cards** (`text/` title cards) work from square (1000×1000) to vertical (1080×1920), with `"ground": "light"` or `"ground": "dark"`.
- **Captions:** `"captions": "clinical-clean"` (default) with dark ink on light moments (`"tone": "light"`), or `"clinical-pill"` (`backed: true`) over bright footage or white screens.

## Which piece for which beat
- Clinical context or topic intro: `patient-card`.
- Heart rate, SpO2, or physiological monitoring: `vitals-strip`.
- Step-by-step protocol, prevention, or symptom list: `symptom-checklist`.
- Therapeutic or biomarker range: `dosage-meter`, `lab-result`.
- Red-flag warning or urgent sign: `risk-alert`.
- Care pathway or recovery stages: `timeline-care`.
- Myth vs fact, before vs after, standard vs new: `compare-panel`.
- Research summary or citation: `study-citation` (always keep `"Example"` / source note accurate).
- Single percentage outcome: `stat-ring`.
- Dosing or daily routine schedule: `medication-card`.
- Progress toward a daily goal (cups, steps, sessions): `hydration-tracker`.
- Upcoming visit and what to bring: `appointment-summary` (never a real patient's details).
- Calm closing reminder: `cta-consult`.
- Title cards & text overlays: `text/headline-slam`, `text/statement`, `text/big-number`, `text/quote-card`, `text/end-card`, `text/keyword-slam`, `text/corner-labels`.

## Ground rules & safety
- **No medical misinformation or fabricated data.** Always label placeholder numbers as illustrative (`"Example figure"`) and cite real studies when replacing sample text.
- **No real patient data (PHI/PII).** Never display real names, medical record numbers, or identifiable diagnoses.
- **Add appropriate disclaimers** in the script or closing card (`cta-consult`) when discussing symptoms, medications, or treatments.
- The method (cut, visual plan, review, approval, quality check) is the same for every theme: follow the `make-video` and `video-rules` playbooks.
