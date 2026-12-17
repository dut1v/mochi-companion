import { describe, it, expect } from 'vitest';
import { resolveAppPaths, USER_DATA_DIR_NAME, DOWNLOADS_DIR_NAME } from './app-paths';

describe('resolveAppPaths', () => {
  it('dev: content root is the project, data in neko-companion', () => {
    const p = resolveAppPaths({ packaged: false, appPath: 'C:\\proj', resourcesPath: 'C:\\e\\resources', appData: 'C:\\A', localAppData: 'C:\\L' });
    expect(p.packaged).toBe(false);
    expect(p.appRoot).toBe('C:\\proj');
    expect(p.contentRoot).toBe('C:\\proj');
    expect(p.userData).toBe('C:\\A\\neko-companion');
    expect(p.configDir).toBe('C:\\A\\neko-companion\\config');
    expect(p.settingsFile).toBe('C:\\A\\neko-companion\\config\\settings.json');
    expect(p.characterFile).toBe('C:\\A\\neko-companion\\config\\character.md');
    expect(p.eventLinesFile).toBe('C:\\proj\\config\\event-lines.json');
    expect(p.downloadsDir).toBe('C:\\L\\Mochi');
  });

  it('packaged: content root is resourcesPath, same data folder', () => {
    const p = resolveAppPaths({
      packaged: true,
      appPath: 'C:\\M\\resources\\app.asar',
      resourcesPath: 'C:\\M\\resources',
      appData: 'C:\\A',
      localAppData: 'C:\\L'
    });
    expect(p.appRoot).toBe('C:\\M\\resources\\app.asar');
    expect(p.contentRoot).toBe('C:\\M\\resources');
    expect(p.userData).toBe('C:\\A\\neko-companion');
    expect(p.eventLinesFile).toBe('C:\\M\\resources\\app.asar\\config\\event-lines.json');
    expect(p.downloadsDir).toBe('C:\\L\\Mochi');
  });

  it('keeps the data folder name the app has always used', () => {
    expect(USER_DATA_DIR_NAME).toBe('neko-companion');
    expect(DOWNLOADS_DIR_NAME).toBe('Mochi');
  });
});
