/** What Windows knows about a running program: its full path and the product name written inside it. */
export interface ProgramInfo {
  path: string;
  product: string | null;
}

const NAME_MAX = 40;

/** Programs people also use over the whole screen: no games. Compared as prefixes of the lower-case exe name. */
const NOT_GAMES: readonly string[] = [
  // browsers
  'chrome.exe', 'msedge.exe', 'firefox.exe', 'zen.exe', 'opera.exe', 'brave.exe', 'vivaldi.exe', 'browser.exe', 'arc.exe', 'librewolf.exe', 'waterfox.exe', 'chromium.exe', 'thorium.exe', 'floorp.exe', 'iexplore.exe',
  // video, music, pictures
  'vlc.exe', 'mpc-', 'mpv.exe', 'potplayer', 'kmplayer', 'wmplayer.exe', 'microsoft.media.player.exe', 'video.ui.exe', 'spotify.exe', 'netflix.exe', 'plex.exe', 'plex media player.exe', 'kodi.exe', 'stremio', 'photos.exe', 'microsoft.photos.exe', 'photoshop.exe', 'illustrator.exe', 'krita.exe', 'gimp-', 'figma.exe', 'afterfx.exe', 'adobe premiere', 'resolve.exe', 'obs64.exe', 'obs32.exe', 'aseprite.exe', 'live2d', 'cubismeditor', 'vroidstudio.exe',
  // work
  'code.exe', 'code - insiders.exe', 'cursor.exe', 'devenv.exe', 'idea64.exe', 'pycharm', 'webstorm', 'rider64.exe', 'clion64.exe', 'studio64.exe', 'sublime_text.exe', 'notepad', 'blender.exe', 'unity.exe', 'unrealeditor', 'ue4editor', 'godot', 'winword.exe', 'excel.exe', 'powerpnt.exe', 'onenote.exe', 'outlook.exe', 'acrobat', 'acrord', 'sumatrapdf', 'obsidian.exe', 'notion.exe', 'claude.exe',
  // calls, chats, remote screens
  'discord', 'telegram.exe', 'whatsapp', 'zoom.exe', 'teams.exe', 'ms-teams.exe', 'skype.exe', 'slack.exe', 'mstsc.exe', 'anydesk.exe', 'teamviewer', 'parsecd.exe', 'vmware', 'virtualbox', 'vmconnect.exe',
  // shops and launchers
  'steam.exe', 'steamwebhelper.exe', 'epicgameslauncher.exe', 'galaxyclient.exe', 'battle.net.exe',
  // Windows
  'windowsterminal.exe', 'cmd.exe', 'powershell', 'pwsh.exe', 'conhost.exe', 'taskmgr.exe', 'applicationframehost.exe', 'systemsettings.exe', 'snippingtool.exe', 'screenclippinghost.exe', 'electron.exe', 'mochi.exe'
];

/** A game: a program from the user's list of games, or one that fills the monitor and is not a known everyday program. */
export function isGame(app: string, fullscreen: boolean, games: readonly string[]): boolean {
  const exe = app.trim().toLowerCase();
  if (exe === '') return false;
  if (games.some((g) => g.trim().toLowerCase() === exe)) return true;
  if (!fullscreen || exe.endsWith('.scr')) return false;
  return !NOT_GAMES.some((n) => exe.startsWith(n));
}

/** Product names that say nothing about the game. */
const EMPTY_PRODUCTS = /^(bootstrappackagedgame|unity|unity player|unreal engine|ue4game|ue5game|electron|nw\.js|godot engine|application|game|launcher|product name|todo:.*|.*openjdk.*|java\b.*|python.*|microsoft.*windows.*)$/i;

const clean = (s: string): string => s.replace(/[™®©«»"“”\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().replace(/ ([:,.!?])/g, '$1');
const cut = (s: string): string => s.slice(0, NAME_MAX).trim();

/** 'StarHarborClient-Win64-Shipping' -> 'Star Harbor'. */
function fromFileName(stem: string): string {
  const bare = stem.replace(/[-_ ](win(64|32|gdk)?|shipping|x64|x86|dx1[12]|vulkan|final|release)(?=$|[-_ ])/gi, '');
  const words = clean(bare.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]{2,})([A-Z][a-z])/g, '$1 $2'));
  const short = words.replace(/ (client|game|launcher)$/i, '');
  return short || words;
}

/** The name she writes for a game: its Steam folder, else the product name, else the file name made readable. */
export function gameName(p: ProgramInfo): string {
  const parts = p.path.split(/[\\/]/).filter((s) => s !== '');
  const common = parts.findIndex((s, i) => s.toLowerCase() === 'common' && parts[i - 1]?.toLowerCase() === 'steamapps');
  if (common !== -1 && common + 2 < parts.length) {
    const folder = clean(parts[common + 1]);
    if (folder !== '') return cut(folder);
  }
  const stem = (parts.at(-1) ?? '').replace(/\.exe$/i, '');
  const product = clean(p.product ?? '');
  // 'StarHarborClient' is a code name, not a title; 'RimWorld' is a title.
  const codeName = /^\S+(Client|Game)$/.test(product);
  if (product !== '' && !EMPTY_PRODUCTS.test(product)) return cut(codeName ? fromFileName(product) : product);
  return cut(fromFileName(stem)) || 'a game';
}
