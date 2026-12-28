# ExtraOver v53 - Shorter on-screen text

Every user-visible string was reviewed for over-explaining: toasts,
tooltips, hints, empty states, confirmations, errors and placeholders.
87 were rewritten to say what happened or what to do, and nothing else.
No behaviour changes.

## Limits applied
- Toast 12 words, confirmation 16 (the consequence only), tooltip 8,
  hint or empty state 20, error 12, placeholder 6
- Kept: key names, button names, menu paths, the one fix for an error and
  any warning that prevents lost work
- No em dashes, "please", "simply" or exclamation marks
- The longest cuts: the prelims "Post to Cost to Date" confirmation (43 to
  15 words), the prelims template confirmation (37 to 15), and five prelims
  and variation health checks (32 to 53 words, now 17 to 19)

## Fixed wording that was wrong
- Five footers said editable cells are yellow. They have been blue since
  v40: CVR Trade, Budget, Value / Claims, S-Curve history and Variations.
- The setup wizard said cost codes are "pre-loaded from the BCIS register".
  New projects start with no cost codes; it now says to add them next.
- Cost Codes footer still said "Category column removed", a leftover note.
- "Tag" and "coded" were both used for linking a line to a variation. The
  register column is "Coded cost", so it is "coded" everywhere now.

## Housekeeping
- CLAUDE.md records the word limits so new text stays short
- Version label to v53

## Verification
- Every user-visible string extracted with the TypeScript AST (851 found);
  after the rewrite none is over its limit and the only em dashes left are
  the "no value" markers in empty cells
- Rewrites applied by a script that rejects any that change a placeholder,
  unbalance HTML tags, break the string's quotes, span lines, use a banned
  word or exceed the limit; the four multi-part strings were edited by hand
- Smoke test, 105 checks: every page and API on a demo and an empty project
  returns, new wording shows and old wording is gone, the empty project's
  health checks use the new text, the demo has no health issues
- `npm run build` and `tsc --noEmit` clean
