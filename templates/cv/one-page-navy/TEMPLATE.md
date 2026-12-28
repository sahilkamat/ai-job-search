# Template: one-page-navy

- **Type:** CV
- **Source extension:** .tex
- **Engine/toolchain:** lualatex
- **Page limit:** 1 page(s)
- **Fonts:** Carlito (metric-compatible with Calibri; from TeX Live / TinyTeX `tlmgr install carlito`)
- **Class/packages:** `article` + local `onepage.sty` (geometry, fontspec, xcolor, enumitem, hyperref). Copy `onepage.sty` next to the CV source.

## Compile command

    cd cv && rm -f <file>.pdf && mkdir -p build && lualatex -interaction=nonstopmode -output-directory=build <file>.tex && mv build/<file>.pdf ./

## Style rules

- Start from `template.tex` and replace every `[PLACEHOLDER]`. Keep one filled master CV and copy it for each application.
- A4, 12.7 mm side margins, navy `#1F3A5F` accents, no hyphenation.
- Header via `\cvheader{NAME IN CAPS}{email \sep phone \sep LinkedIn \sep City, FR}{1-2 line italic tagline}`. The tagline is the profile statement: tailor it per role (role type, start date, internship vs. apprenticeship).
- Section order: Education, Professional Experience, Skills, Leadership & Positions of Responsibility, Research Projects, Achievements. Section titles via `\cvsection{}` (rendered in caps with a navy rule).
- Entries: `\cventry{ORG}{, City, Country}{Role}{Mon YYYY - Mon YYYY}`. Company names in caps for professional experience, normal case for leadership. Dates use an ASCII hyphen with spaces (ATS-safe), never `--` or an en-dash.
- Bullets: `cvbullets` environment, 9.5 pt. Key figures in `\textbf{}`; keep bolding to figures and a few key terms.
- Skills: `\skill{Label}{items}` lines, each ideally one line. Keywords must be supported by the profile (see the keyword guidance in `01-candidate-profile.md`), always visible text.
- No hidden or white text, ever.
- French version: same layout; translate section titles (Formation, Expérience Professionnelle, Compétences, Leadership et Engagements, Projets de Recherche, Distinctions) and use French month abbreviations.

## Known pitfalls

- Content is tight: a full CV fills the whole page. When adding a tailored bullet, cut one elsewhere (lowest relevance first).
- Escape `& % $ #` as usual. `€` can be typed directly (lualatex + Carlito).
- `onepage.sty` must be in the same folder as the `.tex` source or the compile fails with `File onepage.sty not found`.
