/**
 * Guia de medidas mostrado na página do produto.
 *
 * ATENÇÃO, LOJISTA: estas são medidas de REFERÊNCIA para modelagem oversized.
 * Antes de lançar, meça as peças reais e ajuste os números abaixo.
 */
export type SizeGuide = { title: string; columns: string[]; rows: string[][]; note: string };

export const SIZE_GUIDES: Record<'roupas' | 'calcados' | 'unico', SizeGuide> = {
  roupas: {
    title: 'Roupas (modelagem oversized)',
    columns: ['Tamanho', 'Largura (cm)', 'Comprimento (cm)', 'Manga (cm)'],
    rows: [
      ['PP', '54', '68', '22'],
      ['P', '57', '70', '23'],
      ['M', '60', '72', '24'],
      ['G', '63', '74', '25'],
      ['GG', '66', '76', '26'],
      ['XG', '69', '78', '27'],
    ],
    note: 'Peça estendida, medida de axila a axila (largura) e do ombro até a barra (comprimento). Na dúvida entre dois tamanhos, escolha o menor para um caimento oversized mais discreto.',
  },
  calcados: {
    title: 'Tênis',
    columns: ['Numeração (BR)', 'Comprimento do pé (cm)'],
    rows: [
      ['36', '23,5'],
      ['37', '24,0'],
      ['38', '24,7'],
      ['39', '25,3'],
      ['40', '26,0'],
      ['41', '26,7'],
      ['42', '27,3'],
      ['43', '28,0'],
      ['44', '28,7'],
    ],
    note: 'Meça o pé do calcanhar até a ponta do dedo maior, em pé, no fim do dia.',
  },
  unico: {
    title: 'Bonés',
    columns: ['Tamanho', 'Circunferência (cm)'],
    rows: [['Único', '56 a 60 (ajustável)']],
    note: 'Fecho traseiro regulável.',
  },
};

export function guideFor(category: string) {
  if (category === 'tenis') return SIZE_GUIDES.calcados;
  if (category === 'bones') return SIZE_GUIDES.unico;
  return SIZE_GUIDES.roupas;
}
