# OpenPredict

Turns any physics material into a full interactive lesson. Paste notes, add a PDF or photos, or name a topic. It teaches the basics, asks for a guess, then shows what happens and why.

It comes with no lessons. Make your own with an AI key from any provider, or import a lessons file someone gave you. Lessons, progress and the concept graph stay in your browser.

## Run it

You need Node 22 or newer.

```
git clone https://github.com/fxr365/openpredict.git
cd openpredict
npm install
npm run build
npm start
```

Then open http://localhost:3000. `npm start -- -p 8080` uses another port.

## Import lessons

Open **Settings**, choose **Import lessons**, and pick the file. Every lesson in it is added, and nothing about the person who shared it.

To share yours, choose **Download my lessons** in the same place. The file holds only the lessons, not your answers, progress or key.

## Add your AI key

Lessons you already have work without AI. Making new ones, the coach and Ask AI need a key:

1. Open **Settings** and find **Your AI key**.
2. Pick a provider: OpenAI, Anthropic, Google Gemini, OpenRouter, OpenCode Zen, DeepSeek, Groq, Mistral, xAI, Together AI, or **Another provider** with an "OpenAI-compatible" address.
3. Paste your key, choose **Find models**, and pick one. It must support tool calling. To read photos and scanned pages, it must accept images too.
4. Choose **Save and test**.

The key is kept in your browser and is never in an export. The site's server passes it to your provider with each request and doesn't store it, so enter it only on a copy of the site you trust. Your provider charges you, so set a spending limit there.

**A model on your own computer,** such as Ollama: put `ALLOW_LOCAL_AI=1` in `.env.local`, restart, then choose **Another provider** and enter `http://localhost:11434/v1`. Don't turn this on for a site other people can open, because it lets them reach your network through it.

## Settings for whoever runs the site

All of these are optional. Copy `.env.example` to `.env.local` to use them.

| Name | What it does |
|---|---|
| `OPENCODE_API_KEY` | A key for everyone who hasn't added their own. Anyone who can open the site can spend its credit, up to the daily limit |
| `OPENCODE_BASE_URL` | That key's provider. Any OpenAI-compatible address works |
| `OPENCODE_COACH_MODEL` | The coach's model for that key. It must support tool calling |
| `OPENCODE_LESSON_MODEL` | The lesson maker's model for that key. It must support tool calling and images |
| `OPENCODE_DAILY_USD_LIMIT` | AI on that key stops at this much in one day |
| `OPENCODE_LESSONS_PER_DAY` | New lessons per visitor per day on that key |
| `ALLOW_LOCAL_AI` | `1` lets visitors use AI addresses on this computer or network |
| `OPENPREDICT_SAVE_DIR` | A folder, such as `.data/saved`, that keeps everything on the server so every computer shows the same. There are no accounts, so everyone who can open the site shares one set. AI keys are never saved there. Only for a private site |

To start every visitor with some lessons, save a lessons file as `public/my-lessons.json`.

With a cheap model, a lesson has cost about 3 to 5 US cents and taken 5 to 17 minutes. Other models can cost much more. The AI is only called when you make a lesson, send a message or test your key.

## Check it

| Command | What it checks | Costs money |
|---|---|---|
| `npm test` | Physics, checker, sims, scenes, data, coach rules and every test lesson | No |
| `npm run e2e` | The whole site in Chrome, on a desktop and a phone size, with a stand-in for the AI | No |
| `npm run typecheck` | Types | No |
| `npm run lessons -- <case>` | Makes a real lesson from a case in `tests/cases.ts` | Yes |
| `npm run coach-test` | Runs the scripted conversations with the real coach | Yes |

The two paid scripts stop at a total that is set at the top of each file.

## Where things are

```
app/                 pages, and the AI routes
components/          lesson player, sims, concept graph
lib/physics/         engine: every number on the site comes from here
lib/checker/         marks steps, units, vectors and diagrams
lib/lesson-maker/    read, plan, write, check, review
lib/sims/            sim templates and custom scenes
lib/tools/           the AI's tools
lib/coach.ts         the coach and the rules its replies must pass
lib/ask.ts           answers questions about the screen the learner is on
lib/own.ts           lets a request use the learner's own AI key
lib/sync.ts          keeps the browser and the server's copy the same
data/                real data sets, pictures and safe hands-on ideas
tests/lessons/       test lessons, never read by the site
public/pictures/     photos and drawings the lessons can show
```

## Before a public site

- Leave `OPENCODE_API_KEY` empty, so visitors use their own keys, or put a password in front. If you do set it, set a spending cap on that account too.
- Use https, because visitors' keys pass through the site's server.
- The spending and rate limits are counted in one server's memory. If yours runs as several, move the counts in `lib/limits.ts` to a shared store first.
