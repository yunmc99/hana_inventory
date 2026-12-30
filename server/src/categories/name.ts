import { nameKey } from '@hana/core';
import type { Tx } from '../db';
import { AppError } from '../errors';

/** The key of a name that no other category has. */
export async function freeName(tx: Tx, name: string, except: string | null): Promise<string> {
  const key = nameKey(name);
  if (!key) throw new AppError('bad_input', '이름을 넣어 주세요');
  const taken = await tx.query('select 1 from category where name_key = $1 and id is distinct from $2', [key, except]);
  if (taken.rowCount) throw new AppError('taken', '이미 있는 카테고리예요', 409);
  return key;
}
