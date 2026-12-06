# xuexi

This is the web app for reviewing Chinese lessons at `/xuexi`. It uses Vite and Vue 3.

The app is for personal use. It turns lesson notes into cards for daily practice.

- **Today's review:** Practice example sentences from your last two lessons. Tap the Chinese sentence to see its pinyin and translation. Mark it as `言えた` (I said it) or `まだ` (Not yet). Cards marked `まだ` come up again at the end of the day's review.
- **Question word drills:** Answer out loud, then check your answer against the example.
- **Mistake notes:** See phrases you have corrected in past lessons.
- **Practice log:** The app uses `localStorage` to remember which days you practiced and how long your streak is. Live and staging use separate keys.

The app reads from the `xuexi-gas` API. During the build, CI replaces `<API>` in `src/config.js` with the URL in the `API` secret.

## Develop locally

- `npm run dev`: Start the local server.
- `npm test`: Run unit tests with Vitest.
- `npm run build`: Build the live app at base path `/xuexi/`.
- `npm run build:staging`: Build the staging app at base path `/xuexi/staging/`. Set `VITE_STAGING=1` to show the staging banner.
