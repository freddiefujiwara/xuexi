# xuexi

This is the web app for reviewing Chinese lessons at `/xuexi`. It uses Vite and Vue 3.

The app is for personal use. It turns lesson notes into cards for daily practice.

- **Today's review:** Practice example sentences from your last two lessons. Tap the Chinese sentence to see its pinyin and translation. Mark it as `言えた` (I said it) or `まだ` (Not yet). Cards marked `まだ` come up again at the end of the day's review.
- **Question word drills:** Answer out loud, then check your answer against the example.
- **Mistake notes:** See phrases you have corrected in past lessons.
- **Practice log:** The app uses `localStorage` to remember which days you practiced and how long your streak is. Live and staging use separate keys.

The app reads from the `xuexi-gas` API. During the build, CI replaces `<API>` in `src/config.js` with the URL in the `API` secret.

## WebMCP tools

The app registers read-only [WebMCP](https://developer.chrome.com/docs/ai/webmcp) tools, so an AI agent in the browser can read your study material and record without clicking through the screen. The tools read the same `xuexi-gas` data the app shows (with the same 30-minute cache) and the practice log on this device. They do not call the AI judge and do not change any record.

| Tool | Returns |
| --- | --- |
| `list_review_cards` | Lesson review cards (Chinese, pinyin, Japanese, lesson date, grammar point), newest lesson first. Filters: `lesson`, `query`, `limit` (default 20, max 100) |
| `list_drill_questions` | Question-word drill items with model answers. Filters: `qword`, `query`, `limit` |
| `list_vocab_words` | Vocabulary words (old HSK 1 to 3). Filters: `level`, `query` (pinyin tone marks optional), `limit` |
| `get_study_record` | Whether today's review is done, streaks, total minutes and minutes per day for the last `days` days (default 14, max 90) |

The code is in `src/lib/webmcp.js` (shared helper) and `src/lib/webmcpTools.js`. WebMCP is a Chrome origin trial. It works when the WebMCP flag is on in Chrome or after an origin-trial token is added. Other browsers ignore it.

## Develop locally

- `npm run dev`: Start the local server.
- `npm test`: Run unit tests with Vitest.
- `npm run build`: Build the live app at base path `/xuexi/`.
- `npm run build:staging`: Build the staging app at base path `/xuexi/staging/`. Set `VITE_STAGING=1` to show the staging banner.
