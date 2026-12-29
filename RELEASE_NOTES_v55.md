# ExtraOver v55 - Page access checks

## Access checks on three pages
Dashboard, EFC Breakdown and the administrator Users page relied on a check
made one level above them. That check sent the visitor away, but the page had
already been prepared behind it. Each page now checks access itself before it
reads any data, as every other page does.
- Dashboard and EFC Breakdown: project members only
- Users: administrators only
- No change for anyone using a page they have access to
- No schema change

## Smoke tests
`npm test` runs the built app on a throwaway database. It loads every page and
API route, and checks that each one refuses people without access and that no
data is sent with the refusal. Run it after `npm run build`.

## Deferred to v56
- Next.js 16 upgrade
- Moving lines off deleted cost codes, cost code category
- Ending the session of a removed administrator
