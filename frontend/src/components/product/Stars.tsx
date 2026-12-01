import { Star } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useColors } from '../../theme/ThemeProvider';

/** Estrelas de avaliação (só leitura, ou para escolher a nota quando `onChange` é informado). */
export function Stars({ value, size = 14, onChange }: { value: number; size?: number; onChange?: (v: number) => void }) {
  const colors = useColors();
  return (
    <View
      style={{ flexDirection: 'row', gap: onChange ? 6 : 2 }}
      accessibilityRole={onChange ? 'radiogroup' : 'image'}
      accessibilityLabel={`${value.toLocaleString('pt-BR')} de 5 estrelas`}
    >
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = value >= i - 0.25;
        const icon = <Star size={size} color={fill ? colors.gold : colors.lineStrong} fill={fill ? colors.gold : 'transparent'} />;
        return onChange ? (
          <Pressable
            key={i}
            onPress={() => onChange(i)}
            hitSlop={6}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === i }}
            accessibilityLabel={`${i} ${i === 1 ? 'estrela' : 'estrelas'}`}
          >
            {icon}
          </Pressable>
        ) : (
          <React.Fragment key={i}>{icon}</React.Fragment>
        );
      })}
    </View>
  );
}
