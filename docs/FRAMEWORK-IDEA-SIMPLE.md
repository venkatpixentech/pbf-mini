# Mini Games Framework: The Idea in One Page

## The goal

Build many small casino-style games quickly, all on one shared foundation, so each new game only has to build what
is unique to it.

**Server decides, screen shows.** The server decides every result, balance and price. The player's screen only
shows what the server says and passes on the player's taps. The game on the screen can never change an outcome.

## The problem it solves

| Without a framework | With this framework |
|---|---|
| Every game rebuilds loading, layout, errors and translations | Built once in the core, reused by every game |
| Each game looks, loads and fails differently | Every game behaves the same way |
| A fix has to be repeated in every game | A fix in the core reaches every game |
| Starting a game means starting from zero | Starting a game means running one command |

## How it is organised

```
+------------------------------------------------------+
|  CORE: built once, shared by every game              |
|  loading  |  layout  |  errors  |  translations      |
|  timing   |  shared screen parts                     |
+------------------------------------------------------+
        |                |                |
+--------------+  +--------------+  +--------------+
|    Game A    |  |    Game B    |  |    Game C    |   ...
|  its rules,  |  |  its rules,  |  |  its rules,  |
|  art, screen |  |  art, screen |  |  art, screen |
+--------------+  +--------------+  +--------------+
   each game is its own folder and never touches another game
```

## Two tools, each with one job

| Tool | Does | Does not do |
|---|---|---|
| **React** | Screens, buttons, text, game state | Animation of the game action |
| **Pixi** | Draws the animated part (a card flip, a curve, an effect) | Buttons, text, state, talking to the server |

React is always in charge. When a game needs an animation, React hands Pixi the data to draw, and Pixi reports back
when it is done. A game with no animation never loads Pixi at all.

## How a new game is created

1. Run one command: `npm run new-game <name> "<Title>"`.
2. A complete, working game appears in its own folder.
3. Replace the placeholder rules, screen and art with the real game.
4. The game uses the core for everything else.

## Why this design

- **Fast:** new games start from a finished, working base.
- **Consistent:** the same loading, layout and error handling everywhere.
- **Safe to change:** a change in one game cannot break another.
- **Light:** a build contains only one game, and Pixi is loaded only when the game needs it.
- **Easy to maintain:** one owner for state (React), one job for drawing (Pixi).

## What I want the architect to review

1. Is the split between core, game folders, React and Pixi the right one?
2. Is it right to use React for everything except the animated parts, and Pixi only for those?
3. How will the backend be built, so the framework can be connected to it?
