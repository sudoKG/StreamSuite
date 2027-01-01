import * as icons from 'lucide'
import { createAvatar } from '@dicebear/core'
import * as face from '@dicebear/adventurer'
import * as bot from '@dicebear/bottts-neutral'
import * as emoji from '@dicebear/fun-emoji'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { buildSync } from 'esbuild'
const names =
  'Plus X Layers MessageCircle MessagesSquare MessageSquareText Hash Users UsersRound Settings PanelLeft PanelRight Monitor MonitorPlay MonitorUp Radio TowerControl Mic MicOff Volume2 VolumeX Speech AudioLines Bell BellOff Eye EyeOff AtSign Bookmark BookmarkCheck Vote ChartNoAxesColumn ChartColumn ChartColumnBig ChartBar ChartPie Clock Clock3 Compass Menu Pause Play Search Maximize2 Minimize2 Expand ExternalLink SquareArrowOutUpRight ArrowDown ChevronDown ChevronRight ChevronLeft Check CheckCheck Copy Heart Star Gem Gift PartyPopper Crown Sparkles Rocket Coins CircleDollarSign DollarSign UserPlus UserRound UserRoundPlus UserRoundCheck UserRoundMinus Shield ShieldCheck ShieldBan ShieldAlert Ban Timer Trash2 Undo2 Undo Pin PinOff Reply Smile SmilePlus Send SendHorizontal SlidersHorizontal ListFilter ListFilterPlus Filter Ellipsis EllipsisVertical Pencil PenLine RefreshCw Link Link2 Link2Off Download Upload LogOut CircleHelp CircleCheck CircleAlert RadioTower Info Calendar CalendarDays Palette Paintbrush Type List ListMusic History Inbox LayoutDashboard LayoutPanelTop SquareStack FlaskConical Cable Plug PlugZap Zap Activity Headphones MonitorCog ScreenShare WandSparkles Podcast CirclePlay CirclePause BadgeCheck Swords PanelsTopLeft Maximize Minimize AppWindow Image Laptop HeartHandshake MessageSquare PanelLeftClose PanelLeftOpen PanelRightClose PanelRightOpen Eraser ArrowUp'.split(
    ' ',
  )
writeFileSync(
  'public/icons.svg',
  '<svg xmlns="http://www.w3.org/2000/svg">' +
    [...new Set(names)]
      .map((n) => {
        if (!icons[n]) {
          console.log(n)
          return ''
        }
        return (
          '<symbol viewBox="0 0 24 24" id="' +
          n +
          '">' +
          icons[n]
            .map(
              ([tag, a]) =>
                '<' +
                tag +
                ' ' +
                Object.entries(a)
                  .map(([k, v]) => k + '="' + v + '"')
                  .join(' ') +
                '/>',
            )
            .join('') +
          '</symbol>'
        )
      })
      .join('') +
    '</svg>',
)
for (let i = 0; i < 40; i++) {
  const bg = 'b9b1ff f6ba76 89dbc9 f7bbd8 a7c7ff ffdb77 bdf187 97cdfc fa9d77 f59ed6'.split(' ')
  const style = [1, 7, 12, 15, 17].includes(i % 20)
    ? bot
    : [3, 6, 9, 11, 18].includes(i % 20)
      ? emoji
      : face
  writeFileSync(
    'public/avatars/' + i + '.svg',
    createAvatar(style, {
      seed: 'StreamSuite' + i,
      backgroundColor: [bg[i % 10]],
      scale: style == face ? 110 : 96,
    }).toString(),
  )
}
buildSync({
  entryPoints: ['node_modules/@miukyo/ytlc/dist/index.js'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'ytlc.mjs',
  minify: true,
})
let notices =
  'Avatars generated with DiceBear. Adventurer by Lisa Wischofsky and Fun Emoji by Davis Uche are remixed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Bottts by Pablo Stanley (https://bottts.com/).\n'
for (const n of ['lucide', '@fontsource-variable/inter', '@miukyo/ytlc', '@dicebear/core']) {
  const p = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'OFL.txt']
    .map((f) => 'node_modules/' + n + '/' + f)
    .find(existsSync)
  notices +=
    '\n' +
    n +
    '\n' +
    (p
      ? readFileSync(p, 'utf8')
      : 'MIT License, @miukyo/ytlc contributors. See the MIT terms immediately below.') +
    '\n'
}
writeFileSync('NOTICE.txt', notices)
