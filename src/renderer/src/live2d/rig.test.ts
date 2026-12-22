import { describe, expect, it } from 'vitest';
import { FACE_OF } from './face';
import { GESTURES } from './gestures';
import { readRig } from './rig';

const text = (v: unknown, bom = '') => new TextEncoder().encode(bom + JSON.stringify(v));
const motion = (durationSec: number, id: string) =>
  text({ Meta: { Duration: durationSec }, Curves: [{ Target: 'Parameter', Id: id, Segments: [0, 1, 0, durationSec, 1] }] });
const faceNames = Object.values(FACE_OF).filter((f) => f !== null);

function files(): Record<string, Uint8Array> {
  return {
    'Mochi.model3.json': text(
      {
        FileReferences: {
          Moc: 'Mochi.moc3',
          Textures: ['tex/atlas0.png'],
          Physics: 'Mochi.physics3.json',
          Expressions: ['other', ...faceNames].map((Name) => ({ Name, File: `expressions/${Name}.exp3.json` })),
          Motions: {
            Idle: [{ Type: 'S', File: 'motions/speak.motion3.json' }, { Type: 'L', File: 'motions/listen.motion3.json' }],
            Motion: Object.values(GESTURES).map((g) => ({ File: g.file }))
          }
        }
      },
      '\uFEFF'
    ),
    'Mochi.moc3': new Uint8Array([1, 2]),
    'tex/atlas0.png': new Uint8Array([3]),
    'Mochi.physics3.json': text({
      PhysicsSettings: [
        { Output: [{ Destination: { Id: 'ParamHairLockL' } }, { Destination: { Id: 'ParamEndLockL' } }] },
        { Output: [{ Destination: { Id: 'ParamHairTail' } }] }
      ]
    }),
    'motions/speak.motion3.json': motion(3, 'ParamSpeak'),
    'motions/listen.motion3.json': motion(4, 'ParamListen'),
    ...Object.fromEntries(Object.entries(GESTURES).map(([id, g]) => [g.file, motion(2, `Param_${id}`)])),
    ...Object.fromEntries(
      ['other', ...faceNames].map((n) => [`expressions/${n}.exp3.json`, text({ Parameters: [{ Id: `Face_${n}`, Value: 1, Blend: 'Overwrite' }] })])
    )
  };
}

describe('readRig', () => {
  it('sorts the files into what the drawn body needs', () => {
    const rig = readRig(files());
    expect([...rig.moc]).toEqual([1, 2]);
    expect([...rig.texture]).toEqual([3]);
    expect(rig.physics.byteLength).toBeGreaterThan(0);
    // L: she listens (the quiet loop), S: she speaks.
    expect(rig.clips.idle.ids).toEqual(['ParamListen']);
    expect(rig.clips.talk.ids).toEqual(['ParamSpeak']);
    for (const id of ['wave', 'think', 'sulk', 'puff'] as const) expect(rig.clips[id].ids).toEqual([`Param_${id}`]);
    expect(Object.keys(rig.faces).sort()).toEqual([...faceNames].sort());
    expect(rig.faces['happy']).toEqual({ Face_happy: 1 });
    expect([...rig.physicsOutputs]).toEqual(['ParamHairLockL', 'ParamEndLockL', 'ParamHairTail']);
  });

  it.each(['Mochi.model3.json', 'Mochi.moc3', 'tex/atlas0.png', 'Mochi.physics3.json', 'motions/think.motion3.json', 'motions/listen.motion3.json', 'expressions/sad.exp3.json'])(
    'names the missing file: %s',
    (missing) => {
      const f = files();
      delete f[missing];
      expect(() => readRig(f)).toThrow(missing);
    }
  );

  it('names the broken file', () => {
    const f = files();
    f['motions/think.motion3.json'] = new TextEncoder().encode('{"Meta"');
    expect(() => readRig(f)).toThrow('motions/think.motion3.json');
    f['motions/think.motion3.json'] = text({ Meta: {} });
    expect(() => readRig(f)).toThrow('motions/think.motion3.json');
  });

  it('says which loop or face the model lacks', () => {
    const f = files();
    f['Mochi.model3.json'] = text({ FileReferences: { Moc: 'Mochi.moc3', Textures: ['tex/atlas0.png'], Physics: 'Mochi.physics3.json' } });
    expect(() => readRig(f)).toThrow('Mochi.model3.json');
  });
});
