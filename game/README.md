# Long Shot

Long Shot is an unlimited rare-answer trivia game. Each game draws seven prompts, and you have 25 seconds to submit one answer per prompt. Correct answers score 20–100 points based on a fixed, curated rarity ranking. A deep cut earns 85 points and the hidden gem earns 100. Each point moves your submersible 10 metres down, for a maximum depth of 7,000 metres. Skipping, timing out, or submitting an unrecognized answer scores zero.

Play again as often as you like. Consecutive games use different questions, and questions can return in later games. Your personal best is saved in your browser.

## Run locally

From the repository root, serve the game with Python 3.

```sh
python3 -m http.server 8000 --directory game
```

Open [localhost:8000](http://localhost:8000). The game needs no build step, account, API key, or external service.
