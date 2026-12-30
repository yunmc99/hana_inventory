import { artOf, countText, guessCategory, parseCount, type ProductDetail, type ProductInput } from '@hana/core';
import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useAct, useCategories } from '../api/hooks';
import { sameId } from '../api/sameId';
import { api, useOnline } from '../api/session';
import { ProductPicture } from '../art/ProductPicture';
import { CategoryField } from '../category/CategoryField';
import { AboveKeys } from '../ui/AboveKeys';
import { Line } from '../ui/Line';
import { Pill } from '../ui/Press';
import { Footer, OfflineBand, Problem } from '../ui/Screen';
import { useToast } from '../ui/Toast';
import { PhotoButton } from './PhotoButton';
import { sendPhoto } from './photo';
import { Top } from './Top';
import { changes, type Form, formOf, read } from './values';

type Props = {
  title: string;
  back: { label: string; go: () => void };
  /** The product to change, or what is already known about a new one. */
  initial?: Partial<ProductDetail> & { count?: number };
  barcode?: string;
  /** Adds it another way than on its own, and gives back its id. It has no count then, and `make` says what the button does. */
  make?: { words: (form: Form) => string; send: (product: ProductInput) => Promise<string | null> };
  /** The name on an English invoice, which also says what kind of goods it is. */
  hint?: string;
  onSaved: (id: string) => void;
  /** Set when goods are added to a shelf one after another. It goes back to the shelf then, and `more` starts the next one. */
  shelf?: { back: () => void; more: () => void };
  /** Shown above and below the lines. Both can look at what is typed. */
  above?: (form: Form) => ReactNode;
  below?: ReactNode;
};

/** Adds a product, or changes one when `initial` has an id. */
export function ProductForm({ title, back, initial = {}, barcode, make, hint = '', onSaved, shelf, above, below }: Props) {
  const { id } = initial;
  const toast = useToast();
  const online = useOnline();
  const categories = useCategories().data ?? [];
  // The product keeps being read while the form is open. What the person started from must stay still.
  const [before] = useState(initial);
  const [form, setForm] = useState(() => formOf(initial));
  const [chosen, setChosen] = useState(!!id || !!initial.categoryId);
  const [photo, setPhoto] = useState<string>();
  const [problem, setProblem] = useState<string | null>(null);

  // Until the person picks a category, the name says which one it is most likely.
  const guess = chosen ? null : guessCategory(form.name, hint, false);
  const likely = guess && categories.find((c) => c.name === guess.category);
  const kind = likely ? { categoryId: likely.id, sub: likely.subs.includes(guess.sub) ? guess.sub : '' } : { categoryId: form.categoryId, sub: form.sub };
  const art = artOf(categories.find((c) => c.id === kind.categoryId)?.art ?? null, kind.sub);

  const change = (part: Partial<Form>) => {
    setForm((now) => ({ ...now, ...part }));
    setProblem(null);
    save.reset();
  };

  // The answer can get lost after the product was made. Pressing again must not make a second one.
  const [idOf] = useState(() => sameId());
  const save = useAct(
    async () => {
      const typed = read({ ...form, ...kind });
      if ('problem' in typed) throw new Error(typed.problem);
      let saved = id;
      if (saved) {
        const change = changes(before as ProductDetail, typed.values);
        if (Object.keys(change).length) await api.write('PATCH', `/api/products/${saved}`, change);
      } else if (make) {
        saved = (await make.send({ ...typed.values, ...(barcode && { barcode }) })) ?? undefined;
      } else {
        const product = { ...typed.values, ...(barcode && { barcode }), ...(typed.count !== null && { count: typed.count }) };
        const made = await api.write<{ id: string }>('POST', '/api/products', product, idOf(product));
        saved = made.id;
      }
      // The product is safe by now. A photo that does not arrive must not make it look lost.
      const lost = photo ? !saved || (await sendPhoto(saved, photo).then(() => false, () => true)) : false;
      return { saved: saved ?? '', lost };
    },
    {
      quiet: true,
      done: ({ saved, lost }) => {
        toast.show(`${form.name.trim()} ${id ? '고침' : make || shelf ? '추가함' : '등록함'}${lost ? '. 사진은 못 올렸어요' : ''}`, shelf?.more, '하나 더');
        if (shelf) shelf.back();
        else onSaved(saved);
      },
    },
  );

  const press = () => {
    const typed = read({ ...form, ...kind });
    if ('problem' in typed) setProblem(typed.problem);
    else save.mutate(undefined);
  };
  const count = parseCount(form.count);
  return (
    <AboveKeys>
      <Top
        title={title}
        back={back}
        height={150}
        picture={
          <>
            <ProductPicture product={{ id, art: id ? (initial.art ?? art) : art, photoId: initial.photoId }} uri={photo} width={92} />
            <View style={{ position: 'absolute', left: -30, bottom: 12 }}><PhotoButton has={!!photo || !!initial.photoId} onPhoto={setPhoto} /></View>
          </>
        }
      />
      <Problem>{problem ?? save.error?.message}</Problem>
      <OfflineBand />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }}>
        {above?.(form)}
        <Line label="이름" labelWidth={96} value={form.name} onChangeText={(name) => change({ name })} maxLength={200} autoFocus={!id && !form.name} placeholder="예: 새우칩" />
        <Line label="규격" labelWidth={96} value={form.size} onChangeText={(size) => change({ size })} maxLength={100} placeholder="예: 120g" />
        <CategoryField {...kind} note={shelf && kind.categoryId === before.categoryId && kind.sub === before.sub ? '보고 있던 곳으로 골라 뒀어요' : undefined} onChange={(next) => (setChosen(true), change(next))} />
        <Line label="판매가" labelWidth={96} value={form.price} onChangeText={(price) => change({ price })} inputMode="decimal" maxLength={12} placeholder="나중에 넣어도 돼요" />
        <Line label="1박스 개수" labelWidth={96} value={form.perBox} onChangeText={(perBox) => change({ perBox })} inputMode="numeric" maxLength={7} placeholder="모르면 비워 두세요" />
        {!id && !make && <Line label="지금 개수" labelWidth={96} value={form.count} onChangeText={(text) => change({ count: text })} inputMode="numeric" maxLength={9} placeholder="나중에 세어도 돼요" />}
        {below}
        <View style={{ height: 24 }} />
      </ScrollView>
      <Footer>
        <Pill height={60} style={{ flex: 1 }} busy={save.isPending} disabled={!online} onPress={press}>{id ? '저장' : make ? make.words(form) : count === null ? '등록하기' : `등록하고 ${countText(count)}개 넣기`}</Pill>
      </Footer>
    </AboveKeys>
  );
}
