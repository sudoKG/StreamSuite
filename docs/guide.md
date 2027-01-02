[← Back to StreamSuite](../README.md)

# StreamSuite setup and reference

[Start](#start) · [Channels](#channel-support) · [Sign-in](#account-access) · [Extension](#browser-extension) · [Viewer counter](#streamsuite-viewer-counter) · [Spotlight](#spotlight-messages) · [User notes](#user-notes) · [OBS](#obs-and-other-streaming-software) · [Troubleshooting](#troubleshooting) · [Development](#storage-verification-and-development)

A free local multichat app for Windows and OBS. No StreamSuite account, subscription, hosted database, paid forwarding service, or built-in channel limit. Live chat requires internet access. External providers set their own access limits and quotas.

## Start

1. Extract the ZIP if you are using it. Keep the files together. Node.js 22.17 or newer is required. The app was tested with 22.17 on Windows.
2. Double-click **Start StreamSuite.cmd**. Leave its window running. If StreamSuite is already running, the launcher just opens the dashboard.
3. Open [StreamSuite](http://127.0.0.1:4788/chat). The first visit shows sample conversations. Select **Add channel** to enter the real workspace. In a narrow window, open the menu at the upper left first.
4. Click a channel for its own feed. Use **Manage** to pair a browser tab, sign in, retry, or remove the channel and its stored history. Return to **All chats** for the merged feed.
5. To quit, open the session menu at the top and choose **Stop local server**, or press Ctrl+C in the launcher window. Closing a browser tab leaves the server running. The launcher can start it again.

The row above chat shows the full viewer total and a breakdown by platform, including in the chat dock and when you select one channel. The total adds up reported concurrent viewers across all channels, even those hidden from the OBS counter. A dash means the count is unavailable. Someone watching on two platforms can count twice. Connected means the reader is connected. The broadcaster may be offline. A public room can still receive chat while offline.

## Clear the chat display

Click **Clear chat** beside Search before your next stream. In a narrow dock, use the eraser icon. **All chats** clears the combined display and all channel overlays. Select a single channel first to clear just that channel. This only changes what StreamSuite displays. It does not delete messages on the platforms or from local history.

Scroll up in the dashboard or dock to read earlier messages. Choose **Resume chat** to return to new messages. Scrolling back never brings old messages back onto the OBS chat overlay. The display stays cleared across restarts. Search and Saved still work within the 30-day retention period. Activity and the separate Spotlight source keep their own displays.

After updating StreamSuite, refresh any already-open dashboard, dock and OBS chat browser source once so each loads the new controls.

## Channel support

| Source | Setup | Limits |
| --- | --- | --- |
| Twitch | Enter a login or channel URL. The IRC reader tries public access. Sign in if required. | Native badges, Twitch emotes and available BTTV, FFZ and 7TV sets. IRC supplies chat notices. Follows and reward events depend on EventSub permissions. |
| YouTube | Enter a handle, a channel ID or a watch URL. Use a separate watch URL for each simultaneous broadcast. | The public reader uses the unofficial @miukyo/ytlc library. It can fail if the site changes, limits requests or requires sign-in. Connecting an account switches to YouTube Data API polling, which consumes quota. |
| Kick | Enter the channel slug or channel URL. | Checks public chat history every five seconds. Bursts, removals, mod messages and non-chat events can be missed. |
| TikTok | Add `@handle` or `https://www.tiktok.com/@handle/live`. | Experimental Windows reader. Reads visible comments and recognized gift and follow rows. |
| X | Use an `https://x.com/i/broadcasts/…` link or a handle. | Experimental Windows reader. A handle works when the profile exposes a live broadcast link. |
| Rumble | Enter a name, paste a public /user/ or /c/ channel URL, or paste a live video URL. No extension, account or key is needed. | Read-only. Channel names follow new public streams automatically. A video URL stays on that broadcast. Creator alerts via a [private API URL](https://rumble.com/account/livestream-api) are optional and replace the public reader for the session. |

Channel names and local history survive a restart. Public readers retry automatically. API sign-ins, private API URLs and pairing codes must be supplied again after restarting StreamSuite. The app does not import older platform archives, ProChat accounts or settings. Public readers can include some recent history on connection. Coverage varies by platform, and missing provider data cannot be recovered by StreamSuite.

### Scheduled YouTube streams

Add your channel handle once. The public reader checks again every 30 seconds while a scheduled chat is open and every two minutes during a live broadcast. If the channel starts a different live video, StreamSuite switches to its chat. It selects **Live chat** when available and keeps the default feed if YouTube declines the switch.

To choose a particular broadcast, select the YouTube channel in the sidebar and click the gear beside its name. **YouTube stream URL** accepts watch links, live links and youtu.be shares. Click **Use this stream** to pin that video for chat, the viewer counter and any connected sending window. The choice survives a restart. Your local messages and channel settings stay in place.

Choose **Auto-detect** in the same panel to follow the original handle again. If you originally added a video URL, replace the URL for each new broadcast or add a channel handle separately.

## Account access

### Send chat without developer keys

1. Add a Twitch, YouTube or Kick channel. Below the message box, click **Connect to send**. If you already have a destination, choose **Send to → Manage connections**.
2. Check **Sign-in browser**. Opening the dashboard in Firefox selects Firefox by default. You can choose Firefox, Chrome or Edge when installed. The dashboard remembers your selection for new connections. Choose **Connect with** for the platform. Sign in on the platform in the separate window and check which account is active. Never paste a password, cookie or stream key into StreamSuite.
3. Back in StreamSuite, choose **I’m signed in · Open chat**. YouTube needs an active broadcast or a watch URL. If needed, use **Show window** to accept chat rules or **Account** to change the sign-in. Choose **Reopen chat** after resolving an issue.
4. When the message box is detected, select **Done**. Keep the browser window open or minimized. In **Send to**, check the destinations before pressing Enter. Replies use an @mention. Browser sending supports plain text only. Use the platform itself for commands.

**Reconnect confirmed chats at startup** is on by default. After you confirm a Twitch, Kick or YouTube chat, StreamSuite saves the browser choice on this PC and opens that channel’s chat on future launches. A YouTube handle waits for a live broadcast. A watch URL stays on its original video. Reopening a chat never sends a message. Public readers resume independently.

Upgrading from Firefox shortcuts? The first time the updated live dashboard opens in the browser that saved them, StreamSuite imports those confirmations automatically. Future launches work even before the dashboard opens. Firefox keeps the site session in its dedicated profile. Select **Stay signed in** if offered. If your session expires, choose **Account** in the connection panel to sign in again.

Uncheck **Reconnect confirmed chats at startup** in **Connect to send** or **Send to → Manage connections** to pause automatic sending connections. **Disconnect** removes one channel from startup until you reconnect it. Closing a window by itself only closes the current session. The Firefox **Reconnect** shortcuts remain available for manual use.

**Chat ready** means the chat editor was detected. It cannot verify who is signed in or whether you have permission to post. **Submitted in browser** means the site's chat box cleared. Check the platform before retrying an uncertain delivery. Sign-in restrictions, chat modes or layout changes can prevent sending. Browser sending is experimental and leaves the public reader running.

StreamSuite keeps separate profiles in `%LOCALAPPDATA%\StreamSuite` under `ChatFirefox`, `ChatBrowser` (Chrome) and `ChatEdge`. Sign in once in the dedicated profile even if you’re already signed in elsewhere. Channels on the same platform in the same browser share a sign-in. To change browsers, disconnect the existing chat window first, then select a browser and reconnect. To end a site session, sign out on the site before disconnecting.

### Advanced API access

Use this option for moderation, editing stream details, polls and API-based sending. StreamSuite does not provide shared developer keys. Use your own provider app or a valid user access token.

- Open the channel, select **Manage**, and expand **Advanced**. Register a web application at [Twitch](https://dev.twitch.tv/console/apps), [Google](https://console.cloud.google.com/apis/credentials) or [Kick](https://kick.com/settings/developer).
- Set the exact callback URL to `http://localhost:4788/oauth`. For Google, enable YouTube Data API v3 and add your account as a test user if the OAuth app is in testing.
- Supply the client ID and client secret locally, choose **Prepare sign-in**, then continue to the provider. Review the requested permissions there. Return to the dashboard after approval. The app tries to renew the token in memory when the provider issues a refresh token. Disconnect in Manage to forget credentials locally. Revoke access at the provider to revoke the grant.
- Alternatively, expand **Use an existing access token**. The required scopes appear there. Manually supplied tokens expire and must be replaced.

Choose destinations at the bottom of the composer. Enter sends and Shift+Enter starts a new line. Native replies use Twitch or Kick message IDs when available. Other replies use a mention. If some destinations fail, StreamSuite keeps the draft and selects the failed destinations. Check provider chat before retrying after a network failure.

**Stream info** sends a title to the selected authorized channels. Category changes apply to Twitch and Kick. Polls publish to eligible Twitch and YouTube channels and combine the vote counts available from those providers. Keep StreamSuite running until the poll ends. If a provider reports an error, check the native poll before dismissing it locally.

Hover over a message for quick actions or select a name for the profile, history and moderation menu. Timeouts last ten minutes. Only messages with the required platform IDs support moderation. Double-click a locally retained moderation notice to reveal or hide the original. A platform may omit the moderator’s identity or the original text. The chatter list includes recent speakers and up to 1,000 connected Twitch users per authorized channel. It cannot identify anonymous viewers.

## TikTok and X

1. Select **Add channel**, choose **TikTok** or **X**, then enter a handle or live link. The reader starts in the background. On X, a direct broadcast link is the most reliable option. Post links and audio Spaces are different.
2. If chat stays on **Waiting** or **Sign in**, select the channel, then **Manage → Open reader window**. Sign in or complete any platform verification on the site. Use **Return to channel** after sign-in. For an X profile, open the live broadcast if StreamSuite cannot find it automatically. Keep live chat expanded.
3. Select **Hide reader** when chat appears. The muted page stays open in the background. **Retry connection** restarts the reader. The reader checks an idle profile again about every two minutes while hidden. A direct X broadcast link follows only that event.
4. If the site layout prevents detection, expand **Optional extension pairing** to use a regular browser tab instead. **Use built-in reader** switches back. Pairing codes expire when the server stops, and these channels resume with the built-in reader on restart.

The first connection downloads the pinned [Microsoft WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4402.50) from NuGet, verifies its checksum and builds the included Windows helper locally. It needs Windows 10 or 11 with the [WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/), Windows tar and the .NET Framework compiler. No extension, StreamSuite account or third-party chat service is required. The platform may still require a sign-in.

StreamSuite keeps separate WebView2 profiles for X and TikTok under `%LOCALAPPDATA%\StreamSuite\Readers`. These can retain site sign-ins across restarts. To clear a sign-in, sign out in the reader or stop StreamSuite and remove only that platform’s profile folder. Each active page uses memory and may stream muted video. The reader sends recognized chat rows and viewer counts to the local server, which uses the same history and overlay rules as other channels.

Only messages rendered by the platform can appear. Busy chats, site changes, sign-in prompts and restricted streams can cause missing messages or counts. These readers do not send messages or moderate. Keep the extension as a fallback for unsupported layouts.

## Browser extension

Use this read-only fallback when a public feed is unavailable. It copies new rendered chat rows to the local service, including messages that could appear on the overlay. Pair only an intended public stream.

1. Chrome or Edge users can open the Extensions page, enable Developer mode, select **Load unpacked** and choose the included **extension** folder. Firefox users can open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select **extension/manifest.json**. Firefox removes temporary add-ons on restart. Grant the extension local access to 127.0.0.1 if prompted.
2. In StreamSuite, select the channel, **Manage**, **Optional extension pairing**, then **Create pairing code**. Pairing pauses that channel’s automatic reader.
3. Open the matching public stream or popped-out chat in the same browser. Select the StreamSuite extension, paste the code and choose **Pair this tab**. Leave the tab open. Only new rows are forwarded. Check that the popup recognizes the rows and verify new messages in StreamSuite.
4. Select **Stop reading** in the extension to detach. Re-pair after reloading the tab or navigating to another stream. **Retry automatic connection** switches back to the native reader where supported.

A paired tab can have zero recognized messages. Page layouts, cross-origin frames and browser permissions can prevent detection. The popup allows custom CSS selectors for the chat row, author and text. It has no posting ability and never requests cookies. The experimental TikTok and X integrations may miss events, especially gifts and alerts.

## StreamSuite viewer counter

Start StreamSuite once and open [Viewer counter](http://127.0.0.1:4789/) from the chat toolbar. Use **Chat** and **Viewer counter** to switch in the same tab. The tab remembers unsent messages and counter edits when you switch. **Apply to OBS** publishes your design. It runs locally with StreamSuite. The standalone Tally program and its settings remain separate. On the first run, StreamSuite copies the current Tally appearance if Tally is running. Changes made in StreamSuite only affect the new source.

1. In OBS, add a **Browser** source, leave **Local file** unchecked and paste `http://127.0.0.1:4789/overlay`. Use **480 × 120** for the total, **480 × 180** for both rows or **480 × 320** for a vertical layout. Leave the default transparent CSS.
2. Use the switches beside StreamSuite’s saved channels to choose which counts to include. The default includes new channels automatically. **Show** switches between the total, platform breakdown or both. Channels with the same platform are added together. For the most accurate total, avoid selecting both a channel and a duplicate link to the same broadcast.
3. Try the presets and adjust the icon, label, type, colors, background, borders, number format and size. **Apply to OBS** saves to `data/viewer-counter.json`. The source checks the local service every two seconds. Preview backgrounds and sample data never appear in the actual source. Discard restores the last saved configuration.
4. Keep StreamSuite running. You can close the editor. If OBS opens first, refresh its browser source after launching StreamSuite.

StreamSuite’s public readers check Twitch through DecAPI and Kick directly about every 15 seconds, and YouTube and Rumble about every 30 seconds. A bare Rumble name tries the channel and then the user profile if the channel is missing. A Rumble profile link counts distinct live broadcasts in its Live tab. Use the profile or channel instead of a single Rumble video for viewer counts. Some services delay or hide counts. Offline channels contribute zero. Missing counts show a dash and are excluded from the total. One person on two platforms may count twice. TikTok and X use current viewer labels from the built-in reader when available. Abbreviated counts such as 1.4K are approximate. Cumulative views, likes and replay totals are excluded.

## Spotlight messages

In **Tools → Spotlight**, copy the URL for an OBS **Browser** source. Use **800 × 240** and leave **Local file** unchecked. The source is transparent when idle. Choose a theme, accent color, platform icon and optional timer. The timer starts when you feature a message.

- Hover over a message and click its pin to feature it immediately. Click another pin to replace it. For a preview, choose **Message options → Preview Spotlight**.
- Click **Clear** above chat to remove it. Spotlight clears when a deletion reaches the app, the channel is removed or the server restarts. A message selected directly can appear even if you excluded that channel from the regular chat overlay.
- Demo mode previews in the dashboard only. Spotlight uses plain text, with no chat controls or notes in the output.

## User notes

Click a chatter's name or choose **Message options → Private note**. Save, edit or delete a note in the profile. **Tools → User notes** searches names, platforms, channel names and note text.

A **Possible match** shows notes from another channel with the same normalized name. It ignores capitalization, a leading @ and extra spaces. Names alone do not establish identity. Notes stay separate per platform and channel, using the platform user ID when available and the displayed name otherwise.

Notes live in this browser's local storage on this computer. They stay out of the server, OBS sources, Git and the ZIP. An OBS dock or a different browser profile has its own notes. Anyone with access to the same browser profile can read them. Clearing site data removes them. Demo notes are separate.

## OBS and other streaming software

| Use | Local URL |
| --- | --- |
| Spotlight message | [Spotlight browser source](http://127.0.0.1:4788/spotlight.html) |
| Viewer counter | [Viewer browser source](http://127.0.0.1:4789/overlay) |
| Browser source with transparent canvas | [Overlay](http://127.0.0.1:4788/overlay) |
| Custom Browser Dock for chat | [Chat dock](http://127.0.0.1:4788/chat?live&dock) |
| Custom Browser Dock for recent alerts | [Activity dock](http://127.0.0.1:4788/activity?live&dock) |

Use **Overlay** for font, emote size, opacity, horizontal or stacked layout, text effects, fade time and channel visibility. Set fade to zero to retain the latest messages. The copy button beside a channel creates a source restricted to that channel. Demo messages never enter the OBS overlay. Test the preview before streaming. No OBS scene or account settings are changed by installation.

### Text to speech

Click the **down arrow beside the speaker** above chat to open **TTS settings**, or scroll to **Text to speech** in **Settings**. The speaker itself turns reading on and off.

- **Read aloud** selects chat, activity or both.
- **Voice** lists the voices your browser provides. Voices marked **Online** may send text to the voice provider. If your saved voice is unavailable, StreamSuite uses the browser default and keeps your selection for when it returns.
- **TTS volume** ranges from 0% (muted) to 100% (default). **Speed** ranges from 0.5× to 2.0×, with 1.0× as the default.

Use **Test voice** to hear the current choices, then **Save settings** to apply them to new messages. The preview interrupts any speech already playing. StreamSuite may skip messages if the speech queue is full.

#### Optional natural voices

Browser voices work immediately. To add 28 offline US and UK English voices, open **TTS settings** using the arrow beside the speaker above chat. This one-time setup uses npm and downloads the [Kokoro model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) from Hugging Face. Allow about 1 GB of temporary space. The installed pack used 178 MB on Windows x64 and lives in `%LOCALAPPDATA%\StreamSuite\Kokoro-1`, separate from the project.

1. Click **Install natural voices** below the voice picker. You can close settings and keep chatting during setup. Keep StreamSuite running. If a download fails, choose **Retry installation**.
2. When the picker shows **28 natural voices installed**, select a voice. Try **Heart** or **Michael** for US English, or **Emma** for UK English.
3. Choose **Test voice**, then **Save settings**. The speaker toggles automatic reading.

The new voices appear automatically. If you updated from an older server, stop it and relaunch StreamSuite between broadcasts to get the new controls. The standalone **Install natural voices.cmd** installer is also available. Refresh chat after using that installer.

Kokoro runs locally on the CPU without a subscription or API key. The first message can take a few seconds while the model loads. To keep up with live chat, natural speech reads up to 320 characters including the name and keeps one message waiting. The speech process closes after three idle minutes. StreamSuite does not save the audio.

To free about 178 MB, open **TTS settings**, choose **Uninstall natural voices** and confirm with **Uninstall**. This stops local speech and removes the offline pack from this Windows account. Any selected Kokoro voice switches to **Browser default**. Browser voices, speed and volume settings stay intact. Choose **Install natural voices** to bring the pack back at any time.

### Other settings

**Settings** also controls dashboard appearance and optional currency conversion. Currency conversion requests daily rates from Frankfurter and leaves the original amount visible. Activity filtering applies to overlay alerts and read-aloud. Ctrl+K opens search. Scrolling up pauses the feed. Choose Resume to catch up.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The launcher asks for Node.js | Install [Node.js](https://nodejs.org/en/download), then reopen the launcher. Run `node --version` in a new terminal to verify you have 22.17 or newer. |
| The dashboard works but OBS is blank | Check that **Local file** is off and the source URL matches the table above. Refresh the source after starting StreamSuite. Sample messages stay in the dashboard. Spotlight is transparent until you pin a live message. |
| Chat is connected but frozen | Scroll to the bottom or choose **Resume**. If you paired a browser tab, keep the tab open with chat visible. |
| The counter and dashboard disagree | Check the channel switches in **Viewer counter** and choose **Apply to OBS**. The dashboard always totals all channels. Allow time for the next platform refresh. |
| Rumble chat works but the count is missing | Add the channel or profile URL instead of the video URL. Remove duplicate feeds only if you are ready to delete their local history. |
| A note is missing in the OBS dock | Open the browser profile where you saved the note. The OBS dock has separate browser storage. |

## Storage, verification and development

StreamSuite binds only to 127.0.0.1 on ports 4788 and 4789. Use it on a trusted computer. Keep both ports private. Other local processes can access the service. The unencrypted **data/streamsuite.sqlite** stores channel names, settings, polls and messages. Messages, including bookmarks, expire after 30 days with hourly and startup cleanup. Search returns up to 1,000 matches at once. Demo edits are stored separately in browser local storage. Platform data, avatars and emotes may be retrieved from their respective services. The ZIP excludes runtime data.

Run `npm test` for isolated local integration and simulated platform tests. Run `node tests/read-public.mjs` for a short, read-only network check that logs connection status and message arrival without printing chat content. Live results vary. The public reader was tested on Twitch, YouTube and Kick. Authenticated operations were tested with mock responses. The extension, Rumble creator alerts and rendering inside OBS need a real-session check.

Run `node server.mjs` for a console-only start. All runtime dependencies are bundled. Only asset regeneration needs `npm ci` followed by `npm run assets`. See the [third-party notices](../NOTICE.txt).
