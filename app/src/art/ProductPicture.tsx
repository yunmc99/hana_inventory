import type { Art } from '@hana/core';
import { Photo } from './Photo';
import { ProductArt } from './ProductArt';

type Props = { product: { id?: string; art: Art; photoId?: string | null }; /** A photo that is not saved yet. */ uri?: string; width: number };

/** The product's own photo, or the drawing of its kind. Both stand on the shelf. */
export const ProductPicture = ({ product: { id, art, photoId }, uri, width }: Props) =>
  uri || photoId ? (
    <Photo id={photoId ?? undefined} uri={uri} label="상품 사진" style={{ width: width * 1.12, height: width * 1.12, borderTopLeftRadius: 8, borderTopRightRadius: 8 }} />
  ) : (
    <ProductArt art={art} id={id} width={width} style={{ marginBottom: -2 }} />
  );
