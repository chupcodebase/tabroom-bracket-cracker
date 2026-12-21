# Tabroom Bracket Cracker v0.18.0

Maintained by **chupcodebase**. The project aims to support every Tabroom event over time. The current release supports **Lincoln–Douglas (LD)**.

Version 0.18.0 uses wins and seed ranges when the event has no usable speaker-point metrics. If a range straddles the cutoff, the break status is uncertain. Bracket, Round pairings, Find My Path, and HTML/CSV/Excel/text exports suppress speculative opponents in that mode. A layout can still be generated from posted matchups in Checks. Candidate protocol comparisons now sort missing values consistently. Seven local regression suites pass, including checks of the records-only views and four export formats.

The release audit reviewed result discovery and merge behavior, ranking and missing data, the bracket and posted-round solver, UI rendering, export handling, and the extension manifest. Remaining release checks are a fresh strict live audit on Strake and Blake and a visual pass on the installed release. Partial score coverage can still make a scored bracket provisional. Posted matchup compatibility assumes the tournament uses a fixed bracket. The release bundle is for installation and review. Public packaging still needs a license and an explicit choice of anonymized fixtures.


Version 0.17.0 uses light gray for uncertain seed rows and removes the remaining warm background colors. It narrows prediction inputs to prelim records, round results and explicitly linked speaker awards, checks tournament and event IDs where available, restricts requests to same-origin Tabroom results and postings, and prevents concurrent refreshes from replacing the latest results. CSV export prefixes formula-like text, including text with leading whitespace. All seven local regression suites pass.

## Open-source audit

- Data access and privacy. The script uses the browser's existing Tabroom session for same-origin requests. It does not collect usage statistics, store account credentials or send data to an analytics endpoint. Generated exports can include debater names, codes, school names, and scores. Review and anonymize any fixtures or sample exports before publishing them.
- Blind validation. Version 0.16.0 let the generic link collector load a linked Prelims Table. Strake's reported 44/44 result is historical and should be rerun with the stricter 0.17.0 input policy before using it as evidence of a strict blind test. Published seeds, bracket pages and generic result pages are now excluded by the discovery tests.
- Ranking and paths. The validated scope is LD. The default protocol, bye score reconstruction, missing metrics and school protection can affect seeds and paths. With no scored ballots, the qualifier set may be correct even when the tentative ordering is poor. Version 0.18.0 addresses the fully unscored case with record-based ranges.
- Posted-round checks. A compatible layout assumes fixed brackets and does not establish unique seeds. Omitted pairings, later byes, reseeding and cross-event data can leave gaps. Existing tests cover partial rounds, Blue Key, runoff records, candidate ranges, and bracket paths.
- Packaging. A public release should use a clean set of source files and anonymized fixtures. Existing transfer archives, named fixtures, PDFs, screenshots and local outputs should stay out of the public source tree. Choose a license before publishing. Live visual and new blind tests for 0.17.0 remain outstanding.


Version 0.16.0 validates generated layouts before display: a complete unique assignment, descending wins, and compatibility with every supplied posted matchup/bye. Checks now targets the selected event on the Pairings index, offers one-click runoff generation, and shows a verified opening-pairings table with win records. Exact TOC Digital 41805/398706 snapshot test (actual qualifier codes and pairings, lower cohort counts preserved): 19/19 opponent pairs, 13/13 byes, 51/51 qualifier identities, all ranks ordered by wins, all 32 rendered rows marked Posted. This is consistency with observed evidence, not proof of unique seeds. All local regressions pass; live installed v0.16.0 UI has not been verified.


Version 0.15.0 recognizes Runoff postings and infers a conditional nominal field from a complete-looking power-of-two round table, including explicit byes. Use the runoff field in Checks, then generate a possible bracket. The evidence continues to be distinct from the blind estimate; incomplete or ambiguous runoff data is not treated as a fixed bracket. Live TOC Digital Series 1 LD (41805/398706) on Dec 5: 139 entries, 2 undefeated, 14 five-win, 35 four-win; 19 posted debates and 13 byes account for all 51 winning records. Round 6 published no speaker points. The 64-slot, 51-qualifier model fits the observed record/pairing pattern in regression; exact seeds and later opponents are unconfirmed. The new UI has not been installed or visually verified.


Version 0.14.0 removes rounded corners from the overlay, export menu, launch button, controls and HTML exports. Longhorn Classic LD (38583/366929) first-round validation: froze the installed v0.13.0 opening prediction before running the posted-round check. All 32 posted items matched (22 contested pairings plus 10 byes), with no conflicts or uncheckable items. The HL → 2HL → total alternative also matched 32/32. This confirms opening opponents and bye assignments, not exact original seeds or later paths. v0.14.0 changes styling only; ranking regression checks pass.


Version 0.13.0 fixes the overlapping floating table headers by using normal-flow headers consistently. The Speaker Awards view and HTML, CSV, Excel and text exports use the same data and selected estimation metric, with separate published and estimated sections and explicit uncertainty labels. Excel has dedicated speaker worksheets; HTML has a jump link. Bracket-only SVG/PDF remains a visual bracket. Existing regression checks and shared speaker export/HTML escaping checks pass. Live Tampermonkey visual verification has not been performed.


Version 0.12.0 adds a Speaker Awards tab. When a linked awards report is recognized, its published places are displayed separately. Calculated estimate ranks the full available field by selected speaker metric (high-low, double high-low, total or Z1), excluding wins. Other point metrics break ties; missing metrics and equal places are indicated. The official tournament may use different rules. Current bracket exports are unchanged. Ranking regression checks pass; live awards UI has not been verified.


Version 0.11.0 reads posted pairings as well as result tables, recognizes partial round labels, and includes explicitly marked opening-round byes in the fixed-bracket constraints. Checks looks for the tournament Pairings index and filters discovered postings against the event roster. If discovery misses a posting, expand the optional URL field, paste the exact posted round URL, select the nominal round and check again. A later-round bye is uncheckable under this model. Missing rows are not treated as byes. The screenshot fixture from event 366929/tournament 38583 parses six Trips matches and ten explicit byes; live tournament verification was not completed.


Version 0.10.0 adds an actual possible-bracket constructor under Checks. Click Check posted outrounds, then Generate one possible bracket. Record cohorts define possible seed domains; observed opponents constrain which branches can meet. A bounded all-different search finds one layout satisfying those constraints. The example is illustrative, not a predicted or uniquely confirmed seed order. It does not use the alphabetical order of posted pairings as bracket adjacency. Recheck when more rounds are published, then generate again. Missing entries, incompatible records, ambiguous break cutoffs and search limits produce an explanation instead of fabricated output. Tested protocol layouts that fit all posted pairings are also available to preview separately. The blind prelim prediction stays unchanged.

Live Blue Key check: public prelim pages currently show wins but no speaker points. There are one 6-win, eleven 5-win and eighteen 4-win entries. Assuming all 4-2 entries break gives 30 qualifiers / 32 slots / two byes. The search produced an illustrative layout satisfying all 14 posted doubles matches in 31 search nodes. This is a feasibility test, not an exact-seed accuracy result. Sources: ranked_list.mhtml?event_id=368994&tourn_id=38785 and round_results.mhtml?tourn_id=38785&round_id=1465381. No seed or bracket page was used for this test. New tests also cover incompatible evidence and bounded-search failure. The new controls have not been installed into or visually verified in the user's Tampermonkey session.

Version 0.9.0 moves the bulky diagnostics into a separate Checks tab. Open Checks > Check posted outrounds to compare the displayed prediction and five alternative protocols against published elimination opponents. This explicitly uses outround evidence after the blind prelim calculation, never published seed or bracket pages. It checks compatible branches, without assuming higher seeds won prior rounds. Multiple compatible orders remain possible; no order is selected automatically. Partial round labels and unknown entry codes are left uncheckable. Only links in the current event page for the same tournament are read. Results are recomputed when bracket size or qualifier count changes.

Harvard diagnosis (public R1-R6 and Prelim Records): 20 roster entries have fewer than six visible ballots; four ballots contain Phillips Exeter MK, absent from the roster. The 245 figure was sensitivity across alternative protocols, not 245 proven seed errors. Data gaps now cap confidence at medium; record contradictions, missing entire round pages and duplicate entry codes retain low confidence. Public data does not establish whether a missing ballot is a bye, forfeit, withdrawal or omitted result. Florida Blue Key doubles has 14 published opponent pairs; byes may be omitted, so that table alone cannot establish the break count or unique seeds. New tests cover outround parsing, branch compatibility, cutoff handling, unknown codes and candidate order positions. Existing ranking, Harvard path, export and parser regressions pass. This release has not been installed or visually tested in the user's Tampermonkey session.

Version 0.8.0 adds a collapsed Checks panel with missing-round/score, duplicate-ballot/code, unmatched-code and record-consistency diagnostics. Identical repeated ballots are ignored. Five candidate protocols compare seed sensitivity; known event profiles still determine displayed order, while unknown profiles receive uncertainty ranges from the tested alternatives. Agreement does not prove a protocol or exact seed. Find My Path gives conservative opponent pools and flags ranges crossing the qualifier cutoff. Missing data widens the affected entry's range to its win cohort; this is not a statistical confidence interval. Visual brackets and exports remain one provisional layout with uncertainty markers. Tests cover diagnostics, candidate computations, path expansion and existing regressions; no end-to-end live browser visual verification was performed for this release.

Version 0.7.0 adds Round pairings (later rounds explicitly assume higher seeds advance), a Names/School codes selector for the bracket canvas and pairings, and a single-canvas SVG image export. The SVG retains searchable vector text and every match in one image. Print / Save PDF opens a print-ready canvas with a custom one-page size and a visible print button; choose Save as PDF in the browser dialog. Very large brackets may be scaled by browser or printer limits; SVG is the reliable full-size artifact. The on-screen bracket uses the same SVG renderer with elbow connectors, square match boxes and alternating white/gray match backgrounds. There is only one HTML export, in the Export menu.

Version 0.6.1 restores the visual bracket as the main view and replaces the Slack-copy control with Export bracket HTML. The exported file includes a visual bracket, automatic bye advancement, zoom controls, print/PDF, and a Find my path selector displaying named possible opponents by round. It works offline with no external libraries. The whole-field text dump is no longer the default view or HTML export.

Version 0.6.0 simplifies viewing and sharing. Open Bracket for a plain opening-matchup list and every qualifier's possible opponents by round. Download TXT to attach in Slack, or readable HTML for a searchable, wrapping document peers can open with Ctrl+F. Select an entry and choose Copy selected path for Slack to paste a shorter individual path. Nothing is sent automatically. The visual bracket remains under an expandable section. Later opponents depend on winners; uncertain seeds can change paths. Existing CSV and Excel exports remain available.

Version 0.5.3 discovers round-result URLs independently of spelling, recognizes R/Rd/Round/Prelim/Preliminary labels with punctuation and Roman numerals I–XX, and can identify an unfamiliar link using its result-page heading. Pages must contain the expected debate ballot table. Named elimination rounds remain excluded, as do published seeds and bracket inputs. Calculation details list the prelim rounds read and warn when expected rounds are missing. Label/discovery fixtures and all existing ranking/path regression checks pass. These tests cover the parser and calculations; this release was not installed into the user's Tampermonkey session for an end-to-end live test.

Version 0.5.2 fixes Harvard National 2026: recognizes R1–R6 and Rd labels, prioritizes Prelim Records as the complete entry roster, and adds its event protocol. Harvard National is separate from Harvard-Westlake. The corrected calculation puts Lake Highland Prep CG at 70, Waring MB at 59, and St Thomas CO at 6. The 128-slot path pairs 70/59 first, feeding seed 6's matchup next. A raw-points-only audit matched 244/248 full-field positions before opponent-seed tiebreaks; this is not a claim that the entire updated package was live-tested against all 248 seeds.

Version 0.5.1 corrects UKSO to 80 qualifiers in a 128-slot bracket (48 byes), adds the five newly audited 2026 protocols including Jean Ward's opponent-wins-first order, and displays UKSO's unresolved 66–67 reconstruction discrepancy. Approximate Z1 is no longer accepted as an exact Z2 value. Existing exact-metric ties retain a possible seed range.

Version 0.5.0 adds the six audited 2026 event protocols, retains full numeric precision for sorting, and marks incomplete ballots and unknown protocols uncertain. See RANKING-FIXES-2026-10-31.md and BLIND-AUDIT-2026-10-31.md for measured results and limitations. Replace the entire installed script and reload Tabroom.

A local-only Tampermonkey userscript (plus an unpacked Chrome-extension copy) that calculates LD seed order and displays a Tabroom-style elimination bracket.

It includes a Seed List, visual Bracket, Find My Path, separate qualifier/bracket-size controls, automatic byes, CSV/Excel exports, and a standalone searchable HTML bracket that can be shared or printed.

## Install in Tampermonkey

1. Open the Tampermonkey dashboard and choose **Create a new script**.
2. Replace the sample with all of `tabroom-bracket-cracker.user.js` and save.
3. Reload Tabroom, log in, and open the event's **Prelim Records** page.
4. Press **Crack Bracket** at the lower right.

To update an older copy, replace the entire script and confirm the header says `@version 0.18.0`.

## UI improvements in 0.4.1

- A stable toolbar that cannot be covered by the results pane, including on short windows.
- Exports are grouped into one menu to reduce clutter.
- Long methodology text is collapsed under **Calculation details**.
- Compact match cards, aligned round columns, connecting arrows, sticky round headings, and bracket zoom controls.
- Superseded in v0.5.1: UKSO's published bracket has 80 qualifiers; the earlier 64-person setting was incorrect.

## What changed in 0.4.0

- The calculation never fetches or reads **Prelim Seeds** or **Bracket** pages.
- It reads all public numeric prelim-round result pages and calculates points for the whole field, including entries below a Speaker Awards cutoff.
- A missing round (a scheduled bye) is filled with that entry's average score. A blank score in a round the entry actually debated remains `0`; it is not mistaken for a bye.
- It calculates high/low point totals, opponent wins, judge-adjusted points, and average opponent seed.
- It applies the tournament's ordered tiebreak profile. Validated profiles are included for Grapevine 2026 VLD, UKSO 2026 LD, and Loyola 2026 VLD.
- A clean winning-record cutoff is now used automatically. The qualifier count is not forced to a power of two; only the bracket size is.
- The overlay width and controls were isolated and constrained so Tabroom's old site CSS cannot squash the labels.

## Blind validation

The predictions were frozen using only Prelim Records and Round Results before the published seeds/brackets were opened:

- **Grapevine 2026 VLD:** all 36 breaking seeds matched; 36 qualifiers create a 64-slot Trip round with 28 empty/bye slots.
- **UKSO 2026 LD:** all top 64 breaking seeds matched.
- **Loyola 2026 VLD:** all 129 published preliminary seed positions matched. Its 48 entries at 4–2 or better create a 64-slot Trip round with exactly 16 byes.

See `METHODOLOGY.md` for the formulas and the tournament profiles.

## Exports

- **Download CSV:** seed list followed by the full bracket.
- **Download Excel:** Seed List sheet plus a text Bracket sheet.
- **Download Shareable HTML:** complete visual bracket, searchable with Ctrl+F and printable to PDF.

## Chrome extension copy

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the `chrome-extension` folder. Tampermonkey is the recommended/easier install.

## Limits

- Tabroom requires a logged-in browser session for these result pages.
- Tournament directors choose their own tiebreak order. Unknown tournaments use a clearly labeled common fallback profile; confirm it against the tournament rules.
- A final random/coin-flip tiebreak is stable inside Tabroom but cannot be independently reconstructed. Exact ties are marked uncertain.
- Z2 uses a narrower judge comparison population than public round pages fully reveal; the tool labels its derived Z2 as approximate.

