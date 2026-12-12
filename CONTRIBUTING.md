<p align="center"><b>English</b> · <a href="CONTRIBUTING_zh.md">简体中文</a></p>

# Contributing

Please open an issue before a pull request.

## Documents in two languages

Every English guide `X.md` has a Chinese companion `X_zh.md` in the same directory. Edit both together, using English as the reference. Put the language switch on the first line. `tests/test_doc_mirrors.py` checks heading levels, their order and the number of code blocks.

## In-game writing

Read the question, the reply and the follow-up together. If the manager asks whether the watchman could see Dalang’s feet, first establish where the watchman stood. Leave anything hidden by the railing for the player to investigate.

Name buttons for the action they perform. Hints should point to an available person, place or entry. When Granny Li hesitates over the bamboo, let the manager ask about her concern. Reopen dated clues the following morning and check which night “last night” now means.

Record the scrape you can see. Establish who owned the boat separately. **Read the exchange** needs a firsthand account already in the notebook. Test a different witness, an absent witness and a reload. Compare both the visible text and the replay hashes. Gazette headlines, ending records and pending requests can all persist in a save.

Check Chinese and English together for the same facts, sources and degree of certainty. Keep message keys and placeholders intact. After editing content, rebuild it and run the content and font checks.

## Checks

The commands are in [docs/development.md](docs/development.md). The core uses the standard library only and keeps floats out of its state. `tests/core/test_core_rules.py` reads every module of the core except `text/`, the helpers that read what a model wrote. It fails on `/`, on floats, on walking a set, on calls such as `open`, `hash` and `print`, and on an import from outside a short list.
