# log

Append-only record of every wiki operation, newest last. One entry per operation:

```
## YYYY-MM-DD - type - summary

- what changed, with the pages and files involved
```

Types: `ingest`, `query`, `write`, `fix`, `decide`, `lint`, `handoff`. Find entries with `grep "^## " wiki/log.md`. Never edit or remove an old entry; add a new one that corrects it.

## 2026-11-19 - write - wiki created from the wiki-for-projects template

- Core pages, section folders and templates in place. Replace the placeholders in [[context]] and `handoff.md`.

## 2026-11-30 - write - wiki set up for wrapped

- set the project name to wrapped, owner Vetri; removed the ML module: wiki/experiments/, wiki/literature/, wiki/theory/, docs/results.md, docs/claims.md, templates/experiment.md, templates/literature.md, templates/theory.md

## 2026-11-30 - write - project set up from the wiki template
- context and handoff filled with the agreed design for the friends' Wrapped

## 2026-11-30 - write - first build of the app, tested locally
- engine and both cuts carried over from vetri.tech; file readers for Spotify, Apple Music and YouTube; Cloudflare Pages Functions with Access verification; D1 schema; [[deploy]] and [[run-locally]] how-tos

## 2026-11-30 - write - deployed to Cloudflare Pages
- D1 created and schema applied; first deployment live; [[deploy]] steps 1 and 2 done

## 2026-11-30 - write - Cloudflare Access set up; the app is invite only
- Access application, One-time PIN login and the two Access settings done through the Cloudflare MCP; checked from outside; `handoff.md` and [[deploy]] updated

## 2026-11-30 - write - keys set as Pages secrets, app redeployed

## 2026-12-01 - write - phone full screen: Android full screen on Watch, black browser bars while playing, home-screen manifest and icons under /assets/

## 2026-12-01 - decide - the current year opens on December 1 for friends (vetri.tech stays on December 22)

## 2026-12-01 - write - new landing: split comic and film hero, comic-cover year cards, three upload steps with service tabs
