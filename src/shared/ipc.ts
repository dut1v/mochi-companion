export const IPC = {
  getBody: 'overlay:get-body', // invoke -> BodyFilesResult
  setInteractive: 'overlay:set-interactive',
  dragDown: 'overlay:drag-down',
  dragMove: 'overlay:drag-move',
  dragUp: 'overlay:drag-up',
  contextMenu: 'overlay:context-menu',
  cursor: 'overlay:cursor',
  focusWindow: 'overlay:focus',
  overlayIdle: 'overlay:idle', // renderer -> main, no data: bubble hid and nothing is going on
  touch: 'overlay:touch', // renderer -> main, TouchReport: she was petted or poked while not busy
  brainSend: 'brain:send',
  brainEvent: 'brain:event',
  voiceSend: 'voice:send',
  interrupt: 'brain:interrupt',
  voiceMuted: 'voice:muted',
  notice: 'app:notice',
  listenTrouble: 'voice:trouble', // renderer -> main, ListenTrouble: she says so in her words
  doze: 'app:doze', // main -> renderer, boolean: the user is away
  quietInterrupt: 'app:quiet-interrupt', // main -> renderer, no data: drop the current reply (quiet mode starts)
  rendererReady: 'app:renderer-ready',
  voiceConfig: 'voice:config',
  voiceHotkey: 'voice:hotkey',
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  settingsOpenCharacter: 'settings:open-character',
  settingsClearMemory: 'settings:clear-memory',
  settingsChangeHotkey: 'settings:change-hotkey',
  settingsRestart: 'settings:restart',
  settingsRunningApps: 'settings:running-apps',
  settingsPickProgram: 'settings:pick-program', // invoke -> PickedProgram, or null: nothing was picked
  settingsFaces: 'settings:faces', // invoke -> Faces
  settingsOpenSetup: 'settings:open-setup',
  menuGet: 'menu:get', // invoke -> MenuView
  menuDo: 'menu:do', // invoke, MenuCommand -> MenuView, or null: the menu closes
  menuReady: 'menu:ready', // number: the page is drawn and this high
  menuClose: 'menu:close',
  outfitsGet: 'outfits:get', // invoke -> OutfitsView
  outfitsWear: 'outfits:wear', // invoke, Outfit -> what went wrong, or null
  diaryGet: 'diary:get', // invoke -> DiaryView
  diaryTear: 'diary:tear', // invoke, 'YYYY-MM-DD' -> DiaryView, or null: the user kept the page
  diaryChanged: 'diary:changed', // main -> diary window, no data: a page was added or the diary was cleared
  setupView: 'setup:view', // invoke -> SetupPageState
  setupCheck: 'setup:check', // invoke -> SetupPageState (checks the PC again)
  setupChoice: 'setup:choice', // invoke, Choice -> SetupPageState
  setupStart: 'setup:start',
  setupCancel: 'setup:cancel',
  setupRestart: 'setup:restart',
  setupOllamaSite: 'setup:ollama-site', // opens the fixed Ollama download page, no data
  setupChanged: 'setup:changed' // main -> setup window, SetupPageState
} as const;