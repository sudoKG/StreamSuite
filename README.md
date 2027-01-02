![StreamSuite — Local multichat and OBS overlays for Windows](docs/images/streamsuite.jpg)

<p align="center">
  <a href="https://github.com/sudoKG/StreamSuite/archive/refs/heads/main.zip"><strong>Download ZIP</strong></a> &nbsp; · &nbsp;
  <a href="#quick-start">Quick start</a> &nbsp; · &nbsp;
  <a href="#platforms">Platforms</a> &nbsp; · &nbsp;
  <a href="#obs-setup">OBS setup</a> &nbsp; · &nbsp;
  <a href="docs/guide.md">Full guide</a>
</p>

**StreamSuite is a free Windows app that brings Twitch, YouTube, Kick and Rumble chat into one feed.** Keep an eye on the combined viewer count, pin a question from YouTube on stream and reply to Twitch without leaving the dashboard.

It runs on your PC. There’s no StreamSuite account, monthly fee or built-in channel limit. Live feeds need internet access, and each platform sets its own permissions and quotas.

![StreamSuite dashboard with a merged chat feed, per-platform viewer counts and a live activity panel](docs/images/dashboard.jpg)

## Which paid tools can it replace?

If you pay for a multichat dashboard or rent individual OBS widgets, you can run these parts of your setup locally for free.

| Paid tool | What you can do with StreamSuite |
| --- | --- |
| **Multichat dashboard** | Follow every channel together or focus on one. Jump to mentions, bookmark messages and search recent chat with **Ctrl+K**. |
| **Chat overlay** | Pick channels, fonts, emote size, opacity and fade time. Give a single channel its own source or mix them together. |
| **Viewer count widget** | Show a total, individual platform counts or both. Change the design without replacing the OBS source. |
| **On-screen message widget** | Pin a viewer question with one click. Swap in the next question or let a timer clear it. |
| **Chatter notebook** | Save private notes on a profile. A matching name on another channel brings up a **Possible match** with the original platform and notes. Accounts stay separate. |

StreamSuite handles chat and browser overlays. Keep your encoder and any service you use to distribute video to multiple destinations.

## Quick start

1. Install [Node.js 22.17 or newer](https://nodejs.org/en/download) on Windows.
2. [Download StreamSuite](https://github.com/sudoKG/StreamSuite/archive/refs/heads/main.zip), choose **Extract All** and open the extracted folder. Runtime dependencies are included.
3. Double-click **Start StreamSuite.cmd** and keep the launcher window open. The dashboard opens at `http://127.0.0.1:4788/chat`.
4. Try the sample conversations, then choose **Add channel** and enter a channel name or URL. Repeat for each feed and select **All chats**.

**Try it before you go live.** Hover over a sample message and click the pin. You’ll see a Spotlight preview above chat. Demo messages stay out of your OBS sources.

**Start your next stream with a clean chat.** Click **Clear chat** beside Search to clear the dashboard and OBS chat overlay. Scroll up to read earlier messages privately, then choose **Resume chat** to return to the live feed.

**Listen to chat hands-free.** Click the arrow beside the speaker to choose a voice, speed and volume. Browser voices work out of the box. Choose **Install natural voices** in [TTS settings](docs/guide.md#optional-natural-voices) to add 28 offline English voices. This optional pack uses about 178 MB outside the project folder. You can uninstall it from the same panel.

## Platforms

| Platform | What to enter | Reading chat | Viewer count |
| --- | --- | --- | --- |
| **Twitch** | Login or channel URL | Public IRC when available, with Twitch, BTTV, FFZ and 7TV emotes | Yes |
| **YouTube** | `@handle`, channel ID or [scheduled stream URL](docs/guide.md#scheduled-youtube-streams) | Public reader or authorized YouTube Data API | Yes |
| **Kick** | Channel name or URL | Public chat checked every five seconds | Yes |
| **Rumble** | Name, profile, channel or live video URL | Read-only, no extension or account linking | Use a profile or channel |
| **TikTok LIVE** | `@handle` or TikTok LIVE URL | Built-in Windows reader · Experimental, read-only | When displayed |
| **X Live** | Direct broadcast link or `@handle` | Built-in Windows reader · Experimental, read-only | When labeled as watching now |

**TikTok and X work without an extension.** StreamSuite opens the live page in a muted Windows reader. If a platform needs sign-in, select **Manage → Open reader window**. The first connection downloads about 10 MB of Microsoft WebView2 support files. See [reader setup and limitations](docs/guide.md#tiktok-and-x).

**Send chat without developer keys.** Choose **Connect to send** below the message box for Twitch, Kick or YouTube. Check the **Sign-in browser** selection, then sign in on the platform in a separate Firefox, Chrome or Edge window. Confirm in StreamSuite and keep that window open or minimized. StreamSuite reopens confirmed chats at startup by default and waits for YouTube channels to go live. This experimental Windows feature needs no extension. Sites may restrict sign-in or change their chat controls. [Account setup](docs/guide.md#account-access) also covers API access for moderation, stream edits and polls. See [platform limits](docs/guide.md#channel-support).

## OBS setup

Start StreamSuite on the OBS computer. Under **Sources**, add a **Browser** source for each widget you want. Leave **Local file** unchecked and paste the URL.

| Source | Browser source URL | Suggested size |
| --- | --- | --- |
| Chat overlay | `http://127.0.0.1:4788/overlay` | 420 × 720 |
| Viewer counter | `http://127.0.0.1:4789/overlay` | 480 × 180 |
| Spotlight | `http://127.0.0.1:4788/spotlight.html` | 800 × 240 |

For a private control panel inside OBS, add the [chat and activity docks](docs/guide.md#obs-and-other-streaming-software) under **Docks → Custom Browser Docks**. Only put the overlays you want viewers to see in your scene.

### Design your viewer counter

Switch between **Chat** and **Viewer counter** in the same tab. Choose which channels appear on stream, style the numbers against a preview background and click **Apply to OBS**. The background stays in the editor.

![Viewer counter editor showing a total of 1,284 above Twitch, YouTube, Kick and Rumble counts, with layout and appearance controls](docs/images/counter.jpg)

The row above chat always includes all channels, even those you hide in the widget. The total adds reported concurrent viewers, so one person watching on two platforms can count twice. A dash means a count is unavailable.

### Put a question in the spotlight

Open **Tools → Spotlight** to choose a theme, accent color and timer. Pin a live message to show it on stream. Pin another to replace it or choose **Clear** to return the source to transparent.

![Spotlight editor with a sample viewer message, theme controls and an automatic clear timer](docs/images/spotlight.jpg)

## What stays on your PC?

- **Chat history and bookmarks** expire after 30 days in the local SQLite database.
- **Private notes** stay in the browser profile where you wrote them. Clearing site data removes them. Notes never appear in overlays.
- **API tokens** stay in memory. Reconnect after restarting StreamSuite. The dedicated chat browser can remember site sign-ins on this PC. Sign out on the site to remove access.

Use a trusted computer. Local storage is unencrypted. Keep ports `4788` and `4789` private.

[Full setup and troubleshooting guide](docs/guide.md) · [Development and tests](docs/guide.md#storage-verification-and-development) · [Report a problem](https://github.com/sudoKG/StreamSuite/issues)
