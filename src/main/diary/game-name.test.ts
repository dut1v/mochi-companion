import { describe, expect, it } from 'vitest';
import { gameName, isGame } from './game-name';

describe('gameName', () => {
  it.each([
    ['D:\\Steam\\steamapps\\common\\Hades II\\Ship\\Hades2.exe', 'Hades II', 'Hades II'],
    ['D:\\Steam\\SteamApps\\Common\\Celeste\\Celeste.exe', null, 'Celeste'],
    ['C:\\Games\\sv\\StardewValley.exe', 'Stardew Valley', 'Stardew Valley'],
    ['D:\\x\\StarHarborClient-Win64-Shipping.exe', 'BootstrapPackagedGame', 'Star Harbor'],
    ['D:\\x\\StarHarborClient-Win64-Shipping.exe', 'StarHarborClient', 'Star Harbor'],
    ['D:\\x\\StarHarborClient-Win64-Shipping.exe', null, 'Star Harbor'],
    ['D:\\x\\Hollow_Knight.exe', 'Unity', 'Hollow Knight'],
    ['D:\\x\\witcher3.exe', '  The Witcher® 3:  Wild Hunt™ ', 'The Witcher 3: Wild Hunt'],
    ['D:\\x\\HITMAN3.exe', '', 'HITMAN3'],
    ['D:\\x\\RimWorldWin64.exe', 'RimWorld', 'RimWorld'],
    ['D:\\x\\eldenring.exe', 'ELDEN RING™', 'ELDEN RING'],
    ['D:\\x\\javaw.exe', 'OpenJDK Platform 21', 'javaw'],
    ['D:\\x\\game.exe', '«Quoted» name', 'Quoted name'],
    ['D:\\x\\DOOMEternalx64vk.exe', null, 'DOOM Eternalx64vk']
  ])('%s (%s) is %s', (path, product, name) => {
    expect(gameName({ path, product })).toBe(name);
  });

  it('is never longer than 40 characters and never empty', () => {
    expect(gameName({ path: 'D:\\x\\g.exe', product: 'A'.repeat(90) })).toHaveLength(40);
    expect(gameName({ path: 'D:\\x\\Client.exe', product: null })).toBe('Client');
    expect(gameName({ path: '', product: null })).toBe('a game');
  });
});

describe('isGame', () => {
  it('a program over the whole monitor is a game', () => {
    expect(isGame('StarHarborClient-Win64-Shipping.exe', true, [])).toBe(true);
    expect(isGame('StarHarborClient-Win64-Shipping.exe', false, [])).toBe(false);
  });
  it.each(['chrome.exe', 'VLC.exe', 'Code.exe', 'POWERPNT.EXE', 'Godot_v4.8-stable_win64.exe', 'obs64.exe', 'Bubbles.scr', ''])('%s is not, even fullscreen', (app) => {
    expect(isGame(app, true, [])).toBe(false);
  });
  it.each(['Obscure.exe', 'RidersRepublic.exe', 'UnrealTournament.exe', 'PlexusWars.exe'])('%s only looks like an everyday program', (app) => {
    expect(isGame(app, true, [])).toBe(true);
  });
  it("a program from the user's list of games counts in a window too", () => {
    expect(isGame('javaw.exe', false, ['JavaW.exe'])).toBe(true);
    expect(isGame('chrome.exe', false, ['chrome.exe'])).toBe(true);
    expect(isGame('', false, [''])).toBe(false);
  });
});
