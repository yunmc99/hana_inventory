import { MAX_COUNT, type OrderUnit, qtyText } from '@hana/core';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useOnline } from '../api/session';
import { Press } from '../ui/Press';
import { color } from '../ui/theme';
import { Txt } from '../ui/Txt';
import { unitName } from './words';

type Props = { name: string; qty: number; unit: OrderUnit; onChange: (qty: number) => void; min?: number; /** Shown instead of a zero. */ none?: string; back?: string; width?: number; /** The change is stored at once, which needs the server. */ stored?: boolean; /** Stands between the buttons in place of the plain number. */ children?: ReactNode };

/** Fewer, how many, more. */
export function Stepper({ name, qty, unit, onChange, min = 0, none, back = color.air, width = 62, stored = true, children }: Props) {
  const online = useOnline();
  const step = (by: number, sign: string, what: string) => {
    const off = (stored && !online) || qty + by < min || qty + by > MAX_COUNT;
    return (
      <Press
        accessibilityLabel={`${name} ${unitName(unit)} ${what}`.trim()}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(qty + by)}
        style={{ width: 44, height: 48, borderRadius: 16, backgroundColor: back, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.45 : 1 }}
      >
        <Txt size={26} weight={600} line={1.1}>{sign}</Txt>
      </Press>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {step(-1, '−', '빼기')}
      {children ?? (
        <View aria-live="polite" style={{ minWidth: width, paddingHorizontal: 4 }}>
          <Txt size={18} weight={800} tight={4} center numberOfLines={1}>{qty === 0 && none ? none : qtyText(qty, unit)}</Txt>
        </View>
      )}
      {step(1, '+', '더하기')}
    </View>
  );
}
