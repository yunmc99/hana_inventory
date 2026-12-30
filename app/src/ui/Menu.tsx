import { StyleSheet, View } from 'react-native';
import { IconButton, Press } from './Press';
import { color } from './theme';
import { Txt } from './Txt';

export type MenuItem = { name: string; href: string; ready: boolean };

/** Every place in the app, in the order of the menu. Those that are not built yet stay out of sight. */
export const MENU: MenuItem[] = [
  { name: '대시보드', href: '/', ready: true },
  { name: '재고', href: '/stock', ready: true },
  { name: '스캔', href: '/scan', ready: true },
  { name: '발주서', href: '/order', ready: true },
  { name: '입고', href: '/receive', ready: false },
  { name: '거래처', href: '/supplier', ready: false },
  { name: '설정', href: '/settings', ready: true },
];

export const Menu = ({ items, current, onGo, onClose }: { items: MenuItem[]; current: string; onGo: (href: string) => void; onClose: () => void }) => (
  <View style={styles.veil}>
    <Press accessibilityLabel="메뉴 닫기" onPress={onClose} style={{ flex: 1 }} />
    <View accessibilityLabel="메뉴" role="navigation" style={styles.drawer}>
      <IconButton icon="close" label="메뉴 닫기" onPress={onClose} style={{ alignSelf: 'flex-end', marginBottom: 12 }} />
      {items.map((item) => {
        const on = item.href === '/' ? current === '/' : current.startsWith(item.href);
        return (
          <Press key={item.href} accessibilityRole="link" accessibilityLabel={item.name} accessibilityState={{ selected: on }} onPress={() => (onClose(), onGo(item.href))} style={styles.item}>
            <Txt size={26} weight={on ? 800 : 500} tint={on ? color.ink : color.muted} tight={2}>{item.name}</Txt>
          </Press>
        );
      })}
    </View>
  </View>
);

const styles = StyleSheet.create({
  veil: { ...StyleSheet.absoluteFill, zIndex: 9, flexDirection: 'row', backgroundColor: color.veil },
  drawer: { width: 286, paddingTop: 14, paddingRight: 10, paddingBottom: 28, paddingLeft: 32, borderTopLeftRadius: 28, borderBottomLeftRadius: 28, backgroundColor: color.white },
  item: { minHeight: 58, justifyContent: 'center' },
});
