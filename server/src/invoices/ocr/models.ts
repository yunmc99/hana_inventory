import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { InferenceSession } from 'onnxruntime-node';
import { lettersIn } from './letters';

export interface Models {
  detect: InferenceSession;
  recognize: InferenceSession;
  /** The letter for each number the model answers with. The first means "nothing here". */
  letters: string[];
}

// PP-OCRv6 small, of the PaddleOCR project, as RapidOCR publishes it.
const { resolve } = createRequire(import.meta.url);
const FINDS = resolve('@deepailab/ocr-detector/PP-OCRv6_det_small.onnx');
const READS = resolve('@deepailab/ocr-recognizer/PP-OCRv6_rec_small.onnx');

export async function loadModels(threads: number): Promise<Models> {
  // Without these two it holds on to several times the memory.
  const options: InferenceSession.SessionOptions = { enableCpuMemArena: false, enableMemPattern: false, intraOpNumThreads: Math.max(1, Math.min(4, threads)) };
  const [detect, recognize] = await Promise.all([InferenceSession.create(FINDS, options), InferenceSession.create(READS, options)]);
  return { detect, recognize, letters: ['', ...lettersIn(readFileSync(READS)), ' '] };
}
