import { site } from './site';

/**
 * Dados da empresa usados nas páginas institucionais (Sobre, Trocas, Entregas,
 * Privacidade, Termos e Atendimento).
 *
 * PREENCHA com os dados reais da loja. Campo vazio = a frase que depende dele
 * simplesmente não aparece (nada é inventado). Em desenvolvimento, a página mostra
 * um aviso com o que ainda falta preencher.
 *
 * Os textos seguem o Código de Defesa do Consumidor (CDC) e a LGPD, mas são um
 * modelo: peça para um advogado revisar antes de publicar a loja.
 */
export const legal = {
  /** Razão social. Ex.: 'UrbanShop Comércio de Roupas LTDA' */
  companyName: '',
  /** Ex.: 'Rua Exemplo, 123 – Centro – São Paulo/SP – CEP 00000-000' */
  address: '',
  /** WhatsApp com DDD, só números. Ex.: '11999999999' */
  whatsapp: '',
  /** Encarregado de dados (DPO), exigido pela LGPD. Pode ser o próprio dono. */
  dpoName: '',
  /** E-mail para pedidos sobre dados pessoais. Vazio = usa o e-mail de atendimento. */
  dpoEmail: '',
  /** Cidade do foro dos Termos de uso. Ex.: 'São Paulo/SP' */
  forumCity: '',
  /** Prazo para despachar depois do pagamento confirmado (dias úteis). */
  dispatchDays: 2,
  /** Data da última atualização dos textos (AAAA-MM-DD). */
  updatedAt: '2026-12-01',
};

export type LegalSection = { title: string; paragraphs: string[] };
export type LegalPage = { intro?: string; sections: LegalSection[]; missing: string[] };

const email = () => site.supportEmail;
const dpoEmail = () => legal.dpoEmail || site.supportEmail;
const company = () => legal.companyName || site.name;
const whats = () =>
  legal.whatsapp ? `(${legal.whatsapp.slice(0, 2)}) ${legal.whatsapp.slice(2, -4)}-${legal.whatsapp.slice(-4)}` : '';

/** Monta uma frase só se todos os dados existirem. */
const when = (ok: unknown, text: string) => (ok ? [text] : []);

function contactLines() {
  return [
    ...when(email(), `E-mail: ${email()}`),
    ...when(legal.whatsapp, `WhatsApp: ${whats()}`),
    ...when(site.supportHours, `Horário de atendimento: ${site.supportHours}`),
  ];
}

function missingFields(keys: ('cnpj' | 'email' | 'company' | 'address' | 'dpo' | 'forum' | 'hours')[]) {
  const map = {
    cnpj: [!site.cnpj, 'CNPJ (config/site.ts → cnpj)'],
    email: [!site.supportEmail, 'E-mail de atendimento (config/site.ts → supportEmail)'],
    company: [!legal.companyName, 'Razão social (config/legal.ts → companyName)'],
    address: [!legal.address, 'Endereço da empresa (config/legal.ts → address)'],
    dpo: [!legal.dpoName, 'Encarregado de dados (config/legal.ts → dpoName)'],
    forum: [!legal.forumCity, 'Cidade do foro (config/legal.ts → forumCity)'],
    hours: [!site.supportHours, 'Horário de atendimento (config/site.ts → supportHours)'],
  } as const;
  return keys.filter((k) => map[k][0]).map((k) => map[k][1]);
}

export function legalPage(slug: string): LegalPage | null {
  switch (slug) {
    case 'sobre':
      return {
        intro: `${site.name} é uma loja de streetwear premium: camisetas oversized, moletons, shorts, tênis e bonés com design urbano e acabamento de qualidade.`,
        sections: [
          {
            title: 'O que acreditamos',
            paragraphs: [
              'Roupa boa é a que você usa todo dia sem pensar duas vezes. Por isso escolhemos tecidos encorpados, modelagens atuais e peças que combinam entre si.',
              'Comprando com a gente você acompanha cada etapa do pedido pelo app e acumula pontos no Urban Club, nosso programa de fidelidade.',
            ],
          },
          {
            title: 'Empresa',
            paragraphs: [
              ...when(legal.companyName, `Razão social: ${legal.companyName}`),
              ...when(site.cnpj, `CNPJ: ${site.cnpj}`),
              ...when(legal.address, `Endereço: ${legal.address}`),
              ...contactLines(),
            ],
          },
        ].filter((s) => s.paragraphs.length > 0),
        missing: missingFields(['company', 'cnpj', 'address', 'email']),
      };

    case 'trocas-e-devolucoes':
      return {
        intro: 'Queremos que você fique feliz com a sua compra. Se algo não deu certo, a gente resolve.',
        sections: [
          {
            title: 'Arrependimento (7 dias)',
            paragraphs: [
              'Compras feitas pela internet podem ser canceladas em até 7 dias corridos depois do recebimento, sem precisar explicar o motivo (Código de Defesa do Consumidor, art. 49).',
              'Nesse caso devolvemos o valor total pago, incluindo o frete, pelo mesmo meio de pagamento usado na compra.',
            ],
          },
          {
            title: 'Troca de tamanho ou cor',
            paragraphs: [
              'Você pode pedir a troca em até 7 dias corridos depois do recebimento, desde que a peça esteja sem sinais de uso, sem lavagem e com a etiqueta.',
              'A troca depende de termos o tamanho ou a cor desejada em estoque. Se não tivermos, devolvemos o valor ou geramos um crédito, como você preferir.',
            ],
          },
          {
            title: 'Produto com defeito',
            paragraphs: [
              'Se a peça chegou com defeito, você tem até 90 dias depois do recebimento para avisar (CDC, art. 26). Nós pagamos o frete de devolução.',
              'Depois de analisar o produto, trocamos por outro igual, devolvemos o valor ou abatemos do preço, como prevê o CDC (art. 18).',
            ],
          },
          {
            title: 'Como pedir',
            paragraphs: [
              'Fale com a gente informando o número do pedido (começa com URB-), o produto e o motivo. Enviamos as instruções de postagem.',
              ...contactLines(),
            ],
          },
        ],
        missing: missingFields(['email']),
      };

    case 'entregas':
      return {
        intro: 'Entregamos em todo o Brasil. O frete e o prazo aparecem na página do produto (é só digitar o CEP) e no fechamento do pedido.',
        sections: [
          {
            title: 'Prazos',
            paragraphs: [
              `Depois que o pagamento é confirmado, separamos e despachamos o pedido em até ${legal.dispatchDays} dias úteis.`,
              'O prazo de entrega depende da região e é contado em dias úteis a partir da confirmação do pagamento. Pagamentos por PIX e cartão costumam ser confirmados na hora.',
            ],
          },
          {
            title: 'Acompanhamento',
            paragraphs: [
              'Você acompanha cada etapa em "Minha conta > Pedidos": pagamento confirmado, em preparação, saiu para entrega e entregue. Quando o pedido sai, enviamos o código de rastreio por e-mail.',
            ],
          },
          {
            title: 'Frete grátis',
            paragraphs: ['Compras acima do valor mínimo informado no site têm frete grátis. Cupons de frete grátis do Urban Club também valem para qualquer região.'],
          },
          {
            title: 'Problemas na entrega',
            paragraphs: [
              'Se a transportadora não encontrar ninguém no endereço, ela tenta de novo. Se o pedido voltar para nós, entramos em contato para combinar o reenvio.',
              ...contactLines(),
            ],
          },
        ],
        missing: missingFields(['email']),
      };

    case 'privacidade':
      return {
        intro: `Esta política explica quais dados pessoais a ${company()} coleta, para quê, com quem compartilha e como você exerce seus direitos, de acordo com a Lei Geral de Proteção de Dados (Lei 13.709/2018).`,
        sections: [
          {
            title: 'Quem cuida dos seus dados',
            paragraphs: [
              `Controladora: ${company()}${site.cnpj ? `, CNPJ ${site.cnpj}` : ''}${legal.address ? `, ${legal.address}` : ''}.`,
              ...when(legal.dpoName, `Encarregado de dados (DPO): ${legal.dpoName}.`),
              ...when(dpoEmail(), `Contato para assuntos de dados pessoais: ${dpoEmail()}.`),
            ],
          },
          {
            title: 'Dados que coletamos',
            paragraphs: [
              'Cadastro: nome, e-mail, celular, CPF (para a nota fiscal e a entrega), data de nascimento (opcional) e senha (guardada só como código irreversível).',
              'Entrega: endereços que você cadastra.',
              'Compras: produtos, valores, situação do pedido e pontos do Urban Club.',
              'Pagamento: os dados do cartão são enviados direto ao Mercado Pago e protegidos por ele. A loja não vê nem guarda o número do cartão.',
              'Uso do site: informações técnicas necessárias para o funcionamento e a segurança (por exemplo, o tipo de navegador da sessão).',
            ],
          },
          {
            title: 'Para que usamos',
            paragraphs: [
              'Criar e proteger sua conta, processar pagamentos, entregar pedidos, emitir nota fiscal, prestar atendimento e calcular seus pontos no Urban Club (execução de contrato e obrigação legal).',
              'Enviar novidades e ofertas por e-mail e campanhas de aniversário somente se você autorizar. Você pode desligar a qualquer momento em "Minha conta > Privacidade".',
              'Prevenir fraudes e proteger a loja e os clientes (legítimo interesse).',
            ],
          },
          {
            title: 'Com quem compartilhamos',
            paragraphs: [
              'Mercado Pago (pagamentos), transportadoras (entrega), serviço de e-mail (mensagens da conta e dos pedidos) e MongoDB Atlas (hospedagem do banco de dados). Para preencher o endereço consultamos o CEP no ViaCEP, que recebe apenas o CEP.',
              'Não vendemos seus dados.',
            ],
          },
          {
            title: 'Segurança',
            paragraphs: [
              'Usamos conexão criptografada (HTTPS), senhas protegidas com BCrypt, CPF criptografado no banco de dados e sessões que expiram sozinhas. O acesso ao painel da loja é restrito e registrado.',
            ],
          },
          {
            title: 'Por quanto tempo guardamos',
            paragraphs: [
              'Os dados da conta ficam guardados enquanto ela existir. Se você excluir a conta, apagamos os dados pessoais; os registros de venda são mantidos sem identificar você, pelo prazo exigido pela legislação fiscal.',
            ],
          },
          {
            title: 'Seus direitos',
            paragraphs: [
              'Você pode confirmar se tratamos seus dados, acessá-los, corrigi-los, pedir a portabilidade, a eliminação, saber com quem compartilhamos e revogar consentimentos (LGPD, art. 18).',
              'Pelo app: em "Minha conta" você corrige seus dados, baixa uma cópia de tudo ("Privacidade > Baixar meus dados") e exclui a conta.',
              ...when(dpoEmail(), `Para outros pedidos, escreva para ${dpoEmail()}. Respondemos em até 15 dias.`),
              'Você também pode reclamar na Autoridade Nacional de Proteção de Dados (ANPD).',
            ],
          },
          {
            title: 'Cookies',
            paragraphs: [
              'No site usamos apenas armazenamento essencial: manter você conectado (cookie seguro, que o navegador não deixa scripts lerem), a sacola e o tema escolhido. Não usamos cookies de publicidade.',
            ],
          },
        ].filter((s) => s.paragraphs.length > 0),
        missing: missingFields(['company', 'cnpj', 'address', 'dpo', 'email']),
      };

    case 'termos':
      return {
        intro: `Ao criar uma conta ou comprar na ${site.name}, você concorda com estes termos.`,
        sections: [
          {
            title: 'Conta',
            paragraphs: [
              'Para comprar é preciso ter uma conta com dados verdadeiros e e-mail confirmado. A senha é pessoal: não compartilhe.',
              'Podemos suspender contas usadas para fraude ou que violem estes termos.',
            ],
          },
          {
            title: 'Preços, estoque e pedidos',
            paragraphs: [
              'Preços e estoque podem mudar sem aviso, mas o valor do pedido é o confirmado no fechamento da compra.',
              'O estoque fica reservado enquanto o pedido aguarda o pagamento. Pedidos não pagos no prazo informado são cancelados automaticamente e as peças voltam ao estoque.',
            ],
          },
          {
            title: 'Pagamento',
            paragraphs: ['Pagamentos por PIX ou cartão são processados pelo Mercado Pago. O pedido só segue para preparação depois da confirmação do pagamento.'],
          },
          {
            title: 'Cupons e Urban Club',
            paragraphs: [
              'Cupons têm regras próprias (validade, valor mínimo e limite de uso) e não podem ser trocados por dinheiro.',
              'Os pontos do Urban Club são creditados quando o pedido é entregue, não valem dinheiro e não podem ser transferidos. Cupons gerados pelo resgate de pontos são pessoais e valem por 90 dias.',
              'A loja pode alterar as recompensas disponíveis; resgates já feitos continuam valendo.',
            ],
          },
          {
            title: 'Trocas e devoluções',
            paragraphs: ['Seguem a página "Trocas e devoluções" e o Código de Defesa do Consumidor.'],
          },
          {
            title: 'Dados pessoais',
            paragraphs: ['O uso dos seus dados é explicado na Política de privacidade.'],
          },
          {
            title: 'Contato e foro',
            paragraphs: [
              ...contactLines(),
              ...when(legal.forumCity, `Fica eleito o foro da comarca de ${legal.forumCity}, sem prejuízo do direito do consumidor de propor ação no foro do seu domicílio.`),
            ],
          },
        ].filter((s) => s.paragraphs.length > 0),
        missing: missingFields(['email', 'forum']),
      };

    case 'atendimento':
      return {
        intro: 'Tem alguma dúvida sobre pedido, troca ou pagamento? Fale com a gente.',
        sections: [
          { title: 'Canais', paragraphs: contactLines() },
          {
            title: 'Antes de escrever',
            paragraphs: [
              'Tenha em mãos o número do pedido (começa com URB-). Você encontra em "Minha conta > Pedidos" e no e-mail de confirmação.',
              'A situação do pedido e o código de rastreio também aparecem na página do pedido.',
            ],
          },
        ].filter((s) => s.paragraphs.length > 0),
        missing: missingFields(['email', 'hours']),
      };

    default:
      return null;
  }
}
