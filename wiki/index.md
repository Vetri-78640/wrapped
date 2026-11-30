# index

Catalog of every wiki page, one line each: `[[page]] - what it holds`. Read [[context]] first, then only the pages the task needs. `tools/new_page.py` adds lines here; `tools/wikilint.py` fails if a page is missing.

## core

- [[context]] - stable facts: goal, owner, where things live, constraints
- [[sources]] - every source in `raw/`, its origin and trust level
- [[errors]] - corrections register: wrong statements, bugs, tool notes
- [[glossary]] - project terms and abbreviations
- [[log]] - append-only record of every wiki operation

## decisions

- [[decisions/README|decisions]] - how decision records work, and their list
- [[0001-record-decisions]] - keep a decision record for every significant choice

## concepts

- [[concepts/README|concepts]] - what a concept page is for
- [[evidence-tags]] - what [Certain], [Likely], [Guessing] and [User-reported] mean, and when to use each

## howto

- [[howto/README|howto]] - what a how-to page is for
- [[lint-the-wiki]] - run the lint check and fix what it reports
- [[deploy]] - put the app on Cloudflare Pages behind Access, with D1 and its keys
- [[run-locally]] - the full app on this machine, signed in as a test friend
