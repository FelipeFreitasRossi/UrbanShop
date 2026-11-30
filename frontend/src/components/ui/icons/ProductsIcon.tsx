import React, { useId } from 'react';
import Svg, { Defs, Mask, Path, Rect } from 'react-native-svg';

type Props = {
  size?: number;
  color?: string;
  strokeWidth?: number;
  /** Aba selecionada: a camiseta da frente ganha um preenchimento suave. */
  active?: boolean;
};

// Camiseta oversized (ombro caído, corpo reto) desenhada em 18 × 17.
const TEE =
  'M5.4 0.6 1.6 2.3a1.2 1.2 0 0 0-.7 1.4l.8 2.8a.9.9 0 0 0 1.2.6l.9-.4V15a1 1 0 0 0 1 1h8.4a1 1 0 0 0 1-1V6.7l.9.4a.9.9 0 0 0 1.2-.6l.8-2.8a1.2 1.2 0 0 0-.7-1.4L12.6.6c-.6 1.1-2 1.9-3.6 1.9S6 1.7 5.4.6z';

/**
 * Ícone da aba Produtos: duas camisetas sobrepostas (ideia de "coleção"),
 * no mesmo traço dos ícones lucide para combinar com as outras abas.
 */
export function ProductsIcon({ size = 24, color = 'currentColor', strokeWidth = 1.6, active = false }: Props) {
  const maskId = `tee-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Defs>
        {/* Esconde a parte da camiseta de trás que fica atrás da da frente. */}
        <Mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <Rect x="0" y="0" width="24" height="24" fill="#fff" stroke="none" />
          <Path d={TEE} transform="translate(1.5 6.5)" fill="#000" stroke="#000" strokeWidth={strokeWidth * 2.6} />
        </Mask>
      </Defs>
      <Path d={TEE} transform="translate(4.5 2.5)" mask={`url(#${maskId})`} opacity={active ? 0.7 : 0.5} />
      <Path
        d={TEE}
        transform="translate(1.5 6.5)"
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.22 : 0}
      />
    </Svg>
  );
}
