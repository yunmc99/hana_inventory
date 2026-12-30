import { type Art, ARTS } from '@hana/core';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ART_NAMES } from '../art/names';
import { ProductArt } from '../art/ProductArt';
import { Press } from '../ui/Press';
import { Shade } from '../ui/Shade';
import { color } from '../ui/theme';

const COLUMNS = 6;
const ROWS = Array.from({ length: Math.ceil(ARTS.length / COLUMNS) }, (_, i) => ARTS.slice(i * COLUMNS, (i + 1) * COLUMNS));

/** Every drawing a category can have, standing on small shelves. It lies in a panel and reaches its edges. */
export const ArtGrid = ({ art: now, onPick }: { art: Art; onPick: (art: Art) => void }) => (
  <ScrollView role="radiogroup" aria-label="그림 고르기" style={{ maxHeight: 76 * 3.4, marginHorizontal: -20 }}>
    {ROWS.map((row) => (
      <View key={row[0]} style={{ flexDirection: 'row', paddingHorizontal: 8 }}>
        <View style={styles.air}><Shade height={12} /></View>
        {row.map((art) => (
          <Press key={art} accessibilityRole="radio" accessibilityLabel={ART_NAMES[art]} accessibilityState={{ checked: now === art }} aria-checked={now === art} onPress={() => onPick(art)} style={{ flex: 1, height: 76 }}>
            <View style={{ height: 68, alignItems: 'center', justifyContent: 'flex-end' }}><ProductArt art={art} width={44} style={{ marginBottom: -1 }} /></View>
            <View style={{ height: 3, marginHorizontal: 5, backgroundColor: now === art ? color.ink : 'transparent' }} />
          </Press>
        ))}
        {Array.from({ length: COLUMNS - row.length }, (_, i) => <View key={i} style={{ flex: 1 }} />)}
      </View>
    ))}
  </ScrollView>
);

const styles = StyleSheet.create({ air: { position: 'absolute', top: 0, left: 0, right: 0, height: 68, backgroundColor: color.air } });
