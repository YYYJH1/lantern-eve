<p align="center"><b>English</b> · <a href="README_zh.md">简体中文</a></p>

<p align="center"><picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-en-dark.png">
<img alt="Lantern Eve, 灯会前夕. A river town hung with lanterns, and a stone bridge with a stretch of its railing fallen. Three people pass a line along, and “Li Er was at the bridge last night” becomes “Li Er broke the bridge railing last night”." src="docs/assets/banner-en-light.png" width="920"></picture></p>

<p align="center">Five days before the lantern festival, a stretch of the stone bridge's railing breaks. Someone sees Li Er by the bridge that night. By the time word gets around, people are saying he broke the railing.</p>

<p align="center"><b><a href="https://yyyjh1.github.io/lantern-eve/">Play Lantern Eve in your browser</a></b></p>

<p align="center">
<img alt="Python 3.12 or newer" src="https://img.shields.io/badge/python-3.12%2B-3776AB">
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2a3770"></a>
</p>

<p align="center"><picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/play-en-dark.gif">
<img alt="Animated: the first day, from the opening page to the next morning" src="docs/assets/play-en-light.gif" width="880"></picture><br>
<sub>On the first day, ask Granny Li for bamboo and hear Zhou's clerk speak at the teahouse that evening. Li Da brings the bamboo to the bridge the next morning.</sub></p>

The elder sends you to borrow bamboo for the repairs. Granny Li hesitates. If the Lis send the poles today, will the neighbours say tomorrow that the family paid for the damage?

Choose **Trace the source** in your notebook and follow the names back. Who saw Li Er at the bridge? Use **Compare notes** to put the eyewitness account beside the accusation. To reconsider a step, open **Review the broken bridge case** and go back.

That evening at the teahouse, ask the witness to speak if present. Otherwise, read the original words aloud. Once Granny Li agrees, arrange a quantity and a delivery time with Li Da. Check the bridge the next morning. Did the bamboo arrive?

<p align="center"><picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/notebook-en-dark.png">
<img alt="The open notebook. Two accounts are compared on the left. The statement card on the right is still blank." src="docs/assets/notebook-en-light.png" width="880"></picture><br>
<sub>Compare two accounts on the left. On the right, each stroke of 正 marks one note that supports an answer in your statement.</sub></p>

Check the people book for daily routines and promises. If word of the teahouse meeting reaches Shopkeeper Zhou, see the clerk the next day.

Are there fresh scratches on the ferry? Examine the hull at the landing and circle any marks. From 17:00 on day three, visit Xiaoman's House and ask about the night fishing. Put what you hear to the person it concerns, and see whether the story changes.

The Lis and the Zhous stopped speaking years before the railing broke. Granny Li says the clan book left something out. Look it up with the accountant, and if it's true, have the elder write it in with the whole teahouse watching.

From day four you can read your statement to the town once a day. Follow a question back to the entry you cited, then return to that line to revise it. On day five you can still check what you said yesterday and how many believed it.

Who lights the main lantern? Who leads the parade, speaks the blessings, or gets a stall in the front row? What you promise over the five days is what the town sees on the last night. After the festival, select a line in the rumour tree to compare two tellings.

The title page offers two shorter stories. Each saves your progress separately.

- **The Missing Lantern (five days)**. A lantern painted with two carp hung here last night. Now the hook is bare. Who did the carpenter see at the gong? Search the riverbank or stay to help make a spare? The lantern turns up, but whoever took it won't own up. Which two lines will you press them with?
- **The Stranger (seven days)**. A visitor brings a sample lantern to town and claims to have trained at the Cloud Brocade Lantern Shop. Shopkeeper Zhou has already paid a deposit. Examine the cloud pattern on the paper, then hear what the peddler has to say. Before you go back to the inn, decide what to ask, then pick two notes to take along.

<p align="center"><picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/festival-en-dark.png">
<img alt="The whole town on the festival night. The lanterns at every door are lit, and people with lanterns walk from the street over the stone bridge and up to the ancestral hall. The main lantern is lit, and lanterns drift down the river." src="docs/assets/festival-en-light.png" width="880"></picture><br>
<sub>With the bridge repaired, the parade crosses the river and heads for the ancestral hall.</sub></p>

<p align="center"><picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/ending-en-dark.png">
<img alt="The rumour tree at the end of the game. Dashed lines carry false accounts. Numbered circles mark changes in the story. The third is between the schoolmaster and the night watchman." src="docs/assets/ending-en-light.png" width="806"></picture><br>
<sub>Look at ③. Li Da said Li Er was looking for a lantern at the bridge. The schoolmaster told the watchman only that Li Er was there. Select a line in the game to compare the two accounts.</sub></p>

Listen for the river and the voices of the market during the day, or the watchman's clapper at night. The browser makes these sounds as you play. You can turn them off in the menu.

Once the assets load, you can play offline with the built-in dialogue. For live replies, select Alibaba Bailian, DeepSeek or a local Ollama instance in the menu. With a model connected, you can also type a line of your own in a talk. Game rules determine what each person knows. Your browser sends requests directly to the chosen provider and stores the key only if you ask it to. The default budget is 3 yuan per game.

## Try it

To run the web version locally, install Node 22.18 or later and [uv](https://docs.astral.sh/uv/). Open the address Vite prints. The game is laid out for a desktop browser. If the window is smaller than 1200 × 600, the opening page offers a way to continue. You can switch languages in the menu.

```bash
cd web
npm ci
npm run dev
```

You can also run the game on a CPython server. Build the client, start the server and open the address printed in the terminal.

```bash
uv sync
npm --prefix web ci && npm --prefix web run build
uv run lantern-eve play
```

## Learn more

- The [development guide](docs/development.md) covers the project layout, both hosts and the checks to run.
- See the [web client guide](web/README.md) to build and test the page or learn how the game runs in a browser.
- [Model settings](docs/models.md) covers dialogue providers in the browser and on the server.
- [Contributing](CONTRIBUTING.md) explains how to edit dialogue and keep the Chinese and English guides in sync.

## Credits

The game is under the MIT licence. It uses [Pyodide](https://pyodide.org) (MPL-2.0), [PixiJS](https://pixijs.com) (MIT) and [Preact](https://preactjs.com) (MIT). Its body text is set in LXGW WenKai and its titles in Ma Shan Zheng, both under the SIL Open Font License 1.1. [THIRD_PARTY.md](THIRD_PARTY.md) lists every component with its licence.
