import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Pill } from './Press';
import { color } from './theme';
import { Txt } from './Txt';

/** Shows what a request brought. What is already here stays on screen while it is read again, even when that fails. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T, Error>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return children(query.data);
  if (query.isPending) return <ActivityIndicator accessibilityLabel="불러오는 중" color={color.ink} style={{ marginTop: 80 }} />;
  return (
    <Empty title={query.error!.message}>
      <Pill onPress={() => query.refetch()} style={{ marginTop: 20, alignSelf: 'center', paddingHorizontal: 28 }}>다시 불러오기</Pill>
    </Empty>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <View style={{ marginVertical: 64, marginHorizontal: 24 }}>
    <Txt size={20} weight={700} center line={1.5}>{title}</Txt>
    {typeof children === 'string' ? <Txt size={18} center line={1.5}>{children}</Txt> : children}
  </View>
);
