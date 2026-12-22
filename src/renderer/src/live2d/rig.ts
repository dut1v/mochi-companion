import { FACE_OF, parseExpression, type FacePreset } from './face';
import type { MochiRig } from './frame-mixer';
import { GESTURES } from './gestures';
import { parseMotion } from './motion-clip';

/** The model's files, sorted into what the drawn body needs. */
export interface ModelFiles {
  moc: Uint8Array;
  texture: Uint8Array;
  physics: Uint8Array;
  clips: MochiRig['clips'];
  faces: MochiRig['faces'];
  physicsOutputs: ReadonlySet<string>;
}

const MODEL = 'Mochi.model3.json';

interface ModelJson {
  FileReferences?: {
    Moc?: string;
    Textures?: string[];
    Physics?: string;
    Expressions?: { Name?: string; File?: string }[];
    Motions?: Record<string, { Type?: string; File?: string }[]>;
  };
}
interface PhysicsJson {
  PhysicsSettings?: { Output?: { Destination?: { Id?: string } }[] }[];
}

/** Sorts the files main sent (path inside the model folder -> bytes); throws an Error that names what is wrong. */
export function readRig(files: Record<string, Uint8Array>): ModelFiles {
  const bytes = (path: string | undefined, what: string): Uint8Array => {
    if (path === undefined) throw new Error(`${MODEL} has no ${what}`);
    const found = files[path];
    if (!found) throw new Error(`${path} is missing`);
    return found;
  };
  const parse = <T>(path: string | undefined, what: string, read: (json: unknown) => T): T => {
    const raw = bytes(path, what);
    try {
      return read(JSON.parse(new TextDecoder().decode(raw))); // TextDecoder drops a BOM
    } catch (err) {
      throw new Error(`${path}: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
    }
  };

  const refs = parse(MODEL, 'files', (json) => (json as ModelJson | null)?.FileReferences ?? {});
  const loops = Object.values(refs.Motions ?? {}).flat();
  const loop = (type: string) => parse(loops.find((m) => m.Type === type)?.File, `idle loop ${type}`, parseMotion);
  const gesture = (id: keyof typeof GESTURES) => parse(GESTURES[id].file, id, parseMotion);

  const faces: Record<string, FacePreset> = {};
  for (const name of Object.values(FACE_OF)) {
    if (name !== null) faces[name] = parse(refs.Expressions?.find((e) => e.Name === name)?.File, `face ${name}`, parseExpression);
  }
  const physicsOutputs = parse(refs.Physics, 'physics', (json) => {
    const outputs = ((json as PhysicsJson | null)?.PhysicsSettings ?? []).flatMap((s) => s.Output ?? []);
    return new Set(outputs.flatMap((o) => o.Destination?.Id ?? []));
  });

  return {
    moc: bytes(refs.Moc, 'moc'),
    texture: bytes(refs.Textures?.[0], 'texture'),
    physics: bytes(refs.Physics, 'physics'),
    clips: {
      idle: loop('L'), // she listens
      talk: loop('S'), // she speaks
      wave: gesture('wave'),
      think: gesture('think'),
      sulk: gesture('sulk'),
      puff: gesture('puff')
    },
    faces,
    physicsOutputs
  };
}
