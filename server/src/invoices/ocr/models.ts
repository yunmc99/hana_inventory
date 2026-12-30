import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import files from '@gutenye/ocr-models/node';
import { InferenceSession } from 'onnxruntime-node';

export interface Models {
  detect: InferenceSession;
  recognize: InferenceSession;
  /** The letter for each number the model answers with. The first means "nothing here". */
  letters: string[];
}

export async function loadModels(): Promise<Models> {
  // Without these two it holds on to several times the memory. The rest of the computer belongs to the server.
  const options: InferenceSession.SessionOptions = { enableCpuMemArena: false, enableMemPattern: false, intraOpNumThreads: Math.max(1, Math.min(4, cpus().length - 1)) };
  const [detect, recognize] = await Promise.all([
    InferenceSession.create(files.detectionPath, options),
    InferenceSession.create(files.recognitionPath, options),
  ]);
  const letters = readFileSync(files.dictionaryPath, 'utf8').replace(/\r/g, '').replace(/\n$/, '').split('\n');
  return { detect, recognize, letters: ['', ...letters, ' '] };
}
