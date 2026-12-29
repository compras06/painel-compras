import { sql } from "./db";
import type { Scope } from "./types";

type Query = typeof sql;

const COMPANIES = [
  ["robotica-matriz", "Robótica Matriz", 1],
  ["robotica-jaragua", "Robótica Filial Jaraguá", 2],
  ["alltech-maquinas", "Alltech Máquinas", 3],
  ["alltech-tools", "Alltech Tools", 4],
  ["allservice", "Allservice", 5],
] as const;

const seeding = globalThis as unknown as { painelSeed?: Partial<Record<Scope, Promise<void>>> };

export async function ensureSeed(scope: Scope, query: Query = sql): Promise<void> {
  seeding.painelSeed ??= {};
  seeding.painelSeed[scope] ??= seedIfEmpty(scope, query).catch((error: unknown) => {
    seeding.painelSeed![scope] = undefined;
    throw error;
  });
  await seeding.painelSeed[scope];
  await enrichDemo(scope, query);
}

async function enrichDemo(scope: Scope, query: Query): Promise<void> {
  const sync = await query<{ source: string }>("select source from sync_meta where scope = $1", [scope]);
  if (sync[0] && sync[0].source !== "demonstracao") return;
  const id = (value: string) => `${scope}:${value}`;
  const budgets: Array<[string, string, number]> = [
    ["Linha de solda robótica", "CC-4102", 6200000],
    ["Célula de paletização", "CC-4118", 1200000],
    ["Retrofit painel CLP", "CC-4090", 900000],
    ["Dispositivo de solda MIG", "CC-5120", 2100000],
    ["Adequação NR-12 prensa", "CC-5188", 1500000],
    ["Retrofit prensa 400 t", "CC-2281", 7000000],
    ["Manutenção ponte rolante", "CC-2304", 500000],
    ["Proteção de máquina", "CC-2310", 1800000],
    ["Kit usinagem CNC", "CC-3340", 1400000],
    ["Reposição de insertos", "CC-3308", 800000],
    ["Troca de bomba de processo", "CC-7044", 9000000],
    ["Parada de compressor", "CC-7012", 600000],
  ];
  for (const [project, costCenter, target] of budgets) {
    await query(
      `insert into project_budgets (id, scope, project, cost_center, target_cents)
       values ($1,$2,$3,$4,$5) on conflict (id) do nothing`,
      [id(`BUD-${costCenter}`), scope, project, costCenter, target],
    );
  }
  const tracks: Array<[string, string, string | null, number | null, number | null, string | null, string | null, string | null, string | null, string | null, boolean]> = [
    ["AT-510", "Conjunto servo", "CC-4102", 5200000, 4876000, "2026-12-10T12:00:00.000Z", "2026-12-28T00:00:00.000Z", null, "2026-12-18T12:00:00.000Z", null, false],
    ["AT-511", "Conjunto ponte", "CC-2304", 500000, 428000, "2026-12-16T12:00:00.000Z", "2026-12-24T00:00:00.000Z", "2026-12-23T12:00:00.000Z", "2026-12-22T16:40:00.000Z", null, false],
    ["AT-512", "Conjunto NR-12", "CC-5188", 1500000, null, "2026-12-12T12:00:00.000Z", null, null, null, null, false],
    ["AT-513", "Conjunto compressor", "CC-7012", 600000, 312000, "2026-12-08T12:00:00.000Z", "2026-12-20T00:00:00.000Z", null, null, "divergente", false],
    ["AT-514", "Conjunto CNC", "CC-3340", 1400000, 1568000, "2026-12-15T12:00:00.000Z", "2026-12-27T00:00:00.000Z", null, null, null, false],
  ];
  for (const row of tracks) {
    await query(
      `update alltrack_items
       set assembly = $1, cost_center = $2, target_cents = $3, purchased_cents = $4, released_at = $5,
           promised_at = $6, delivered_at = $7, pc_issued_at = $8, invoice_status = $9, closed = $10
       where scope = $11 and id = $12 and (target_cents is null or assembly = 'Sem conjunto' or delivered_at is null)`,
      [row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10], scope, id(row[0])],
    );
  }
  await query(
    `update quotes set target_cents = coalesce(target_cents, total_cents + 250000), released_at = coalesce(released_at, updated_at)
     where scope = $1 and total_cents > 0`,
    [scope],
  );
  await query(
    `insert into quotes (
      id, scope, company_id, stage, supplier, project, cost_center, item_summary, total_cents,
      next_action, ready_for_pc, doubt_open, budget_summary, updated_at
    ) values ($1,$2,$3,'orcado_aguardando_pc','FUSOPAR',$4,'CC-4102','Parafusos sextavados e porcas M8',186400,'Emitir PC',true,false,$5,$6)
     on conflict (id) do nothing`,
    [
      id("COT-1091"),
      scope,
      id("robotica-matriz"),
      "Linha de solda robótica",
      "CSV do pedido ainda não: fornecedor FUSOPAR: 1 cadastro pelo nome (006637/00) sem confirmação por CNPJ.",
      "2026-12-18T12:00:00.000Z",
    ],
  );
  await query(
    `update orders set issued_at = coalesce(issued_at, case when status = 'emitido' then updated_at else null end),
       released_at = coalesce(released_at, updated_at)
     where scope = $1`,
    [scope],
  );
  await query(
    `insert into quotes (
      id, scope, company_id, stage, supplier, project, cost_center, item_summary, total_cents,
      next_action, ready_for_pc, doubt_open, budget_summary, updated_at
    ) values ($1,$2,$3,'aguardando_orcamento','Pafer',$4,'CC-2199','Parafusos e porcas de fixação',0,'Cobrar validade da proposta',false,false,'Cotação de fixadores.',$5)
     on conflict (id) do nothing`,
    [id("COT-1088"), scope, id("robotica-matriz"), "Linha de solda robótica", "2026-12-10T12:00:00.000Z"],
  );
  await query(
    `insert into kpi_snapshots (scope, payload, updated_at) values ($1,$2,$3)
     on conflict (scope) do nothing`,
    [
      scope,
      JSON.stringify({
        travaEnvioCotacoes: { ativa: true, ate: "04/01/2027", motivo: "Recesso" },
        preparoCotacoes2027: { total: 108, comFornecedorHistoricoExato: 41, semFornecedorHistoricoExato: 67 },
      }),
      "2026-12-22T18:00:00.000Z",
    ],
  );
}

async function seedIfEmpty(scope: Scope, query: Query): Promise<void> {
  const existing = await query<{ n: string }>("select count(*)::text as n from companies where scope = $1", [scope]);
  if (Number(existing[0]?.n ?? 0) > 0) return;
  await seedScope(scope, query);
}

async function seedScope(scope: Scope, query: Query): Promise<void> {
  const id = (value: string) => `${scope}:${value}`;

  for (const [companyId, name, order] of COMPANIES) {
    await query(
      "insert into companies (id, scope, name, sort_order) values ($1, $2, $3, $4) on conflict (id) do nothing",
      [id(companyId), scope, name, order],
    );
  }

  const quotes: Array<{
    id: string;
    company: string;
    stage: string;
    supplier: string;
    project: string;
    cc: string;
    summary: string;
    total: number;
    next: string;
    ready: boolean;
    doubt: boolean;
    doubtSince: string | null;
    doubtText: string | null;
    budget: string;
  }> = [
    {
      id: "COT-1042",
      company: "robotica-matriz",
      stage: "orcado_aguardando_pc",
      supplier: "Metalúrgica Horizonte Ltda",
      project: "Linha de solda robótica",
      cc: "CC-4102",
      summary: "Servo motor 1,5 kW, redutor planetário e cabo de potência",
      total: 4876000,
      next: "Emitir PC com a proposta vencedora",
      ready: true,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Três propostas recebidas. Horizonte ficou 6% abaixo da segunda colocada, com prazo de 12 dias úteis.",
    },
    {
      id: "COT-1048",
      company: "robotica-matriz",
      stage: "aguardando_cadastro",
      supplier: "Componentes Serra Azul",
      project: "Célula de paletização",
      cc: "CC-4118",
      summary: "Sensor indutivo M12 e suporte de fixação",
      total: 864000,
      next: "Cadastrar item no SB1 antes do PC",
      ready: false,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Fornecedor novo. Código Protheus ainda não existe para o sensor.",
    },
    {
      id: "COT-1051",
      company: "robotica-matriz",
      stage: "aguardando_orcamento",
      supplier: "Automação Rio Claro",
      project: "Retrofit painel CLP",
      cc: "CC-4090",
      summary: "Módulo de expansão 16 entradas e fonte 24 V",
      total: 0,
      next: "Cobrar retorno do orçamento",
      ready: false,
      doubt: true,
      doubtSince: "2026-12-19T09:10:00.000Z",
      doubtText: "Fornecedor não confirmou prazo nem se o módulo é a revisão atual.",
      budget: "Pedido de cotação enviado em 18/12. Sem retorno comercial até agora.",
    },
    {
      id: "COT-1033",
      company: "robotica-jaragua",
      stage: "orcado_aguardando_pc",
      supplier: "Usinagem Pampa",
      project: "Dispositivo de solda MIG",
      cc: "CC-5120",
      summary: "Base usinada, pinos guia e buchas temperadas",
      total: 1935000,
      next: "Aprovar emissão do PC",
      ready: true,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Usinagem Pampa entregou desenho revisado e preço fechado. Frete incluso até Jaraguá.",
    },
    {
      id: "COT-1055",
      company: "robotica-jaragua",
      stage: "aguardando_orcamento",
      supplier: "Elétrica Campos Gerais",
      project: "Adequação NR-12 prensa",
      cc: "CC-5188",
      summary: "Cortina de luz e relé de segurança",
      total: 0,
      next: "Aguardar proposta formal",
      ready: false,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Visita técnica feita. Proposta prometida para 26/12.",
    },
    {
      id: "COT-1029",
      company: "alltech-maquinas",
      stage: "orcado_aguardando_pc",
      supplier: "Hidráulica Costa Sul",
      project: "Retrofit prensa 400 t",
      cc: "CC-2281",
      summary: "Cilindro hidráulico, mangueiras e bloco manifold",
      total: 7624000,
      next: "Resolver bloqueio de cadastro do fornecedor",
      ready: false,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Menor preço, porém o fornecedor está com cadastro vencido no Protheus.",
    },
    {
      id: "COT-1060",
      company: "alltech-maquinas",
      stage: "aguardando_cadastro",
      supplier: "Rolamentos Ipê",
      project: "Manutenção ponte rolante",
      cc: "CC-2304",
      summary: "Rolamento autocompensador e mancal SN",
      total: 428000,
      next: "Incluir código SB1 do rolamento",
      ready: false,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Item de reposição. Descrição do fabricante diverge do cadastro antigo.",
    },
    {
      id: "COT-1018",
      company: "alltech-tools",
      stage: "aguardando_orcamento",
      supplier: "Distribuidora Vale Norte",
      project: "Reposição de insertos",
      cc: "CC-3308",
      summary: "Inserto de metal duro e porta-ferramenta",
      total: 0,
      next: "Pedir IPI e validade da proposta",
      ready: false,
      doubt: true,
      doubtSince: "2026-12-18T14:40:00.000Z",
      doubtText: "Proposta veio sem IPI, sem validade e sem marca do inserto.",
      budget: "Pré-orçamento por WhatsApp. Falta proposta formal com impostos.",
    },
    {
      id: "COT-1064",
      company: "alltech-tools",
      stage: "orcado_aguardando_pc",
      supplier: "Ferramentas Horizonte Sul",
      project: "Kit usinagem CNC",
      cc: "CC-3340",
      summary: "Fresa de topo, pinça ER32 e jogo de insertos",
      total: 1568000,
      next: "Gerar CSV e emitir PC",
      ready: true,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Proposta completa. Pagamento 28 dias. Entrega em 8 dias úteis.",
    },
    {
      id: "COT-1040",
      company: "allservice",
      stage: "aguardando_cadastro",
      supplier: "Vedações Litoral",
      project: "Parada de compressor",
      cc: "CC-7012",
      summary: "Jogo de juntas e retentor do compressor",
      total: 312000,
      next: "Cadastrar fornecedor e item",
      ready: false,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Compra de emergência. Fornecedor ainda não está no cadastro.",
    },
    {
      id: "COT-1071",
      company: "allservice",
      stage: "orcado_aguardando_pc",
      supplier: "Bombas Serra Verde",
      project: "Troca de bomba de processo",
      cc: "CC-7044",
      summary: "Bomba centrífuga 7,5 cv e acoplamento",
      total: 9840000,
      next: "Aguardar aprovação do valor antes do PC",
      ready: false,
      doubt: false,
      doubtSince: null,
      doubtText: null,
      budget: "Valor acima da alçada do comprador. Aprovação pendente no card APR-2204.",
    },
    {
      id: "COT-1074",
      company: "alltech-maquinas",
      stage: "aguardando_orcamento",
      supplier: "Chapas União",
      project: "Proteção de máquina",
      cc: "CC-2310",
      summary: "Chapa de aço 3 mm e perfil dobrado",
      total: 0,
      next: "Cobrar orçamento revisado",
      ready: false,
      doubt: true,
      doubtSince: "2026-12-20T08:05:00.000Z",
      doubtText: "Primeira proposta veio sem espessura confirmada e sem prazo de corte.",
      budget: "Aguardando revisão do desenho pelo fornecedor.",
    },
  ];

  for (const quote of quotes) {
    await query(
      `insert into quotes (
        id, scope, company_id, stage, supplier, project, cost_center, item_summary, total_cents,
        next_action, ready_for_pc, doubt_open, doubt_since, doubt_text, budget_summary
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      on conflict (id) do nothing`,
      [
        id(quote.id),
        scope,
        id(quote.company),
        quote.stage,
        quote.supplier,
        quote.project,
        quote.cc,
        quote.summary,
        quote.total,
        quote.next,
        quote.ready,
        quote.doubt,
        quote.doubtSince,
        quote.doubtText,
        quote.budget,
      ],
    );
  }

  const items: Array<[string, string, string, number, string, string | null, string | null, number | null, number | null, number]> = [
    ["IT-1042-1", "COT-1042", "Servo motor 1,5 kW com encoder", 4, "UN", "MOT-1500", "SB1-88421", 780000, 3120000, 1],
    ["IT-1042-2", "COT-1042", "Redutor planetário 1:10", 4, "UN", "RED-110", "SB1-88430", 390000, 1560000, 2],
    ["IT-1042-3", "COT-1042", "Cabo de potência blindado 8 m", 4, "PC", "CAB-08", "SB1-77102", 49000, 196000, 3],
    ["IT-1048-1", "COT-1048", "Sensor indutivo M12 PNP NA", 20, "UN", null, null, 32000, 640000, 1],
    ["IT-1048-2", "COT-1048", "Suporte de fixação em alumínio", 20, "UN", "SUP-M12", "SB1-66011", 11200, 224000, 2],
    ["IT-1051-1", "COT-1051", "Módulo de expansão 16 entradas digitais", 2, "UN", "CLP-EXP16", "SB1-54002", null, null, 1],
    ["IT-1051-2", "COT-1051", "Fonte chaveada 24 V 10 A", 2, "UN", "FNT-2410", "SB1-54018", null, null, 2],
    ["IT-1033-1", "COT-1033", "Base usinada do dispositivo MIG", 2, "UN", "USI-BASE", "SB1-90110", 620000, 1240000, 1],
    ["IT-1033-2", "COT-1033", "Pino guia temperado 12 mm", 16, "UN", "PIN-12", "SB1-90118", 18500, 296000, 2],
    ["IT-1033-3", "COT-1033", "Bucha temperada 12 mm", 16, "UN", "BUC-12", "SB1-90119", 24900, 398400, 3],
    ["IT-1055-1", "COT-1055", "Cortina de luz categoria 4", 1, "CJ", "SEG-CL4", "SB1-33001", null, null, 1],
    ["IT-1055-2", "COT-1055", "Relé de segurança 24 V", 2, "UN", "SEG-REL", "SB1-33014", null, null, 2],
    ["IT-1029-1", "COT-1029", "Cilindro hidráulico 160 mm", 2, "UN", "HID-160", "SB1-22040", 2480000, 4960000, 1],
    ["IT-1029-2", "COT-1029", "Mangueira alta pressão 2 m", 8, "PC", "HID-MG2", "SB1-22055", 86000, 688000, 2],
    ["IT-1029-3", "COT-1029", "Bloco manifold 4 vias", 2, "UN", "HID-MAN", "SB1-22061", 988000, 1976000, 3],
    ["IT-1060-1", "COT-1060", "Rolamento autocompensador 22216", 4, "UN", null, null, 74000, 296000, 1],
    ["IT-1060-2", "COT-1060", "Mancal SN 516", 4, "UN", "MAN-516", "SB1-11880", 33000, 132000, 2],
    ["IT-1018-1", "COT-1018", "Inserto de metal duro CNMG 120408", 50, "UN", "INS-CNMG", "SB1-45010", null, null, 1],
    ["IT-1018-2", "COT-1018", "Porta-ferramenta 25 mm", 6, "UN", "POR-25", "SB1-45022", null, null, 2],
    ["IT-1064-1", "COT-1064", "Fresa de topo 12 mm 4 cortes", 10, "UN", "FRE-12", "SB1-45100", 18600, 186000, 1],
    ["IT-1064-2", "COT-1064", "Pinça ER32 12 mm", 10, "UN", "PIN-ER32", "SB1-45108", 4200, 42000, 2],
    ["IT-1064-3", "COT-1064", "Jogo de insertos para faceamento", 8, "JG", "INS-FAC", "SB1-45120", 167500, 1340000, 3],
    ["IT-1040-1", "COT-1040", "Jogo de juntas do compressor", 2, "JG", null, null, 98000, 196000, 1],
    ["IT-1040-2", "COT-1040", "Retentor do eixo 45 mm", 4, "UN", null, null, 29000, 116000, 2],
    ["IT-1071-1", "COT-1071", "Bomba centrífuga 7,5 cv", 1, "UN", "BOM-75", "SB1-77001", 9120000, 9120000, 1],
    ["IT-1071-2", "COT-1071", "Acoplamento elástico", 1, "UN", "ACO-75", "SB1-77008", 720000, 720000, 2],
    ["IT-1074-1", "COT-1074", "Chapa de aço 3 mm 2000 x 1000", 12, "PC", "CHP-3", "SB1-12003", null, null, 1],
    ["IT-1074-2", "COT-1074", "Perfil dobrado para proteção", 18, "M", "PER-DOB", "SB1-12040", null, null, 2],
  ];

  for (const item of items) {
    await query(
      `insert into quote_items (
        id, scope, quote_id, description, qty, unit, protheus_code, sb1_code, unit_cents, total_cents, sort_order
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (id) do nothing`,
      [id(item[0]), scope, id(item[1]), item[2], item[3], item[4], item[5], item[6], item[7], item[8], item[9]],
    );
  }

  const comparisons: Array<[string, string, string, string | null, string | null, string | null, string | null, string | null, string | null, string | null, number]> = [
    ["CMP-1042-1", "COT-1042", "Metalúrgica Horizonte Ltda", "R$ 48.760,00", "Incluso", "12 dias úteis", "28 dias", "0%", "15/01/2027", "Horizonte", 1],
    ["CMP-1042-2", "COT-1042", "Automação Rio Claro", "R$ 51.940,00", "R$ 680,00", "18 dias úteis", "21 dias", "não informado", "10/01/2027", "não informado", 2],
    ["CMP-1042-3", "COT-1042", "Componentes Serra Azul", "R$ 53.200,00", "não informado", "não informado", "14 dias", "3,25%", "não informado", "Serra Azul", 3],
    ["CMP-1033-1", "COT-1033", "Usinagem Pampa", "R$ 19.350,00", "Incluso", "10 dias úteis", "28 dias", "0%", "20/01/2027", "Pampa", 1],
    ["CMP-1033-2", "COT-1033", "Metalúrgica Horizonte Ltda", "R$ 21.080,00", "R$ 420,00", "14 dias úteis", "21 dias", "não informado", "não informado", "não informado", 2],
    ["CMP-1029-1", "COT-1029", "Hidráulica Costa Sul", "R$ 76.240,00", "R$ 1.150,00", "20 dias úteis", "30/60", "não informado", "05/01/2027", "Costa Sul", 1],
    ["CMP-1029-2", "COT-1029", "Bombas Serra Verde", "R$ 79.900,00", "Incluso", "não informado", "28 dias", "5%", "não informado", "Serra Verde", 2],
    ["CMP-1064-1", "COT-1064", "Ferramentas Horizonte Sul", "R$ 15.680,00", "Incluso", "8 dias úteis", "28 dias", "0%", "31/01/2027", "Horizonte Sul", 1],
    ["CMP-1064-2", "COT-1064", "Distribuidora Vale Norte", "R$ 16.410,00", "não informado", "12 dias úteis", "não informado", "não informado", "18/01/2027", "não informado", 2],
    ["CMP-1071-1", "COT-1071", "Bombas Serra Verde", "R$ 98.400,00", "R$ 890,00", "15 dias úteis", "28 dias", "5%", "12/01/2027", "Serra Verde", 1],
    ["CMP-1071-2", "COT-1071", "Hidráulica Costa Sul", "R$ 101.200,00", "não informado", "22 dias úteis", "não informado", "não informado", "não informado", "Costa Sul", 2],
    ["CMP-1048-1", "COT-1048", "Componentes Serra Azul", "R$ 8.640,00", "R$ 190,00", "7 dias úteis", "14 dias", "não informado", "08/01/2027", "não informado", 1],
    ["CMP-1060-1", "COT-1060", "Rolamentos Ipê", "R$ 4.280,00", "Incluso", "5 dias úteis", "21 dias", "0%", "não informado", "Ipê", 1],
    ["CMP-1040-1", "COT-1040", "Vedações Litoral", "R$ 3.120,00", "não informado", "4 dias úteis", "à vista", "não informado", "não informado", "não informado", 1],
    ["CMP-1018-1", "COT-1018", "Distribuidora Vale Norte", "não informado", "não informado", "não informado", "não informado", "não informado", "não informado", "não informado", 1],
  ];

  for (const row of comparisons) {
    await query(
      `insert into quote_comparisons (
        id, scope, quote_id, supplier, total, freight, lead_time, payment, ipi, validity, brand, sort_order
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do nothing`,
      [id(row[0]), scope, id(row[1]), row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10]],
    );
  }

  const approvals: Array<[string, string | null, string, string, string, number, string, string, string, string, string, string | null, string | null, string | null]> = [
    [
      "APR-2201",
      "COT-1042",
      "whatsapp",
      "Comercial Horizonte",
      "Metalúrgica Horizonte Ltda",
      4876000,
      "26/12/2026",
      "Fechar a proposta vencedora antes do reajuste anunciado para janeiro.",
      "A linha de solda fica sem servo e o prazo da célula atrasa pelo menos duas semanas.",
      "Bom dia. Confirmamos a compra dos 4 servos, 4 redutores e 4 cabos da cotação COT-1042, no valor de R$ 48.760,00, com frete incluso e prazo de 12 dias úteis. Podem reservar o material e enviar a confirmação do pedido?",
      "pendente",
      "robotica-matriz",
      "Linha de solda robótica",
      "CC-4102",
    ],
    [
      "APR-2202",
      "COT-1033",
      "email",
      "pcp.jaragua@exemplo-alltech.local",
      "Usinagem Pampa",
      1935000,
      "27/12/2026",
      "O dispositivo de solda precisa entrar em usinagem ainda esta semana.",
      "A filial Jaraguá perde a janela de montagem e o dispositivo fica parado.",
      "Prezados,\n\nSolicito a emissão do pedido da cotação COT-1033, Usinagem Pampa, no valor de R$ 19.350,00, referente ao dispositivo de solda MIG do CC-5120. Prazo combinado: 10 dias úteis, frete incluso até Jaraguá.\n\nAtenciosamente,\nCompras",
      "pendente",
      "robotica-jaragua",
      "Dispositivo de solda MIG",
      "CC-5120",
    ],
    [
      "APR-2203",
      "COT-1064",
      "whatsapp",
      "Vendas Horizonte Sul",
      "Ferramentas Horizonte Sul",
      1568000,
      "28/12/2026",
      "O kit de usinagem está abaixo do estoque mínimo e a CNC já está sem insertos de faceamento.",
      "A usinagem da Tools para no próximo turno por falta de ferramenta.",
      "Olá. Podemos seguir com o kit da COT-1064 no valor de R$ 15.680,00? Precisamos das fresas, pinças e insertos com entrega em até 8 dias úteis. Confirmem disponibilidade, por favor.",
      "pendente",
      "alltech-tools",
      "Kit usinagem CNC",
      "CC-3340",
    ],
    [
      "APR-2204",
      "COT-1071",
      "email",
      "diretoria.operacoes@exemplo-alltech.local",
      "Bombas Serra Verde",
      9840000,
      "29/12/2026",
      "O valor de R$ 98.400,00 ultrapassa a alçada do comprador e a bomba atual está com vazamento.",
      "O processo da Allservice pode parar se a bomba falhar antes da troca.",
      "Prezados,\n\nPeço aprovação para emitir o PC da bomba centrífuga 7,5 cv e do acoplamento, cotação COT-1071, fornecedor Bombas Serra Verde, total de R$ 98.400,00. A bomba em operação apresenta vazamento e o prazo de troca é de 15 dias úteis.\n\nAtenciosamente,\nCompras",
      "pendente",
      "allservice",
      "Troca de bomba de processo",
      "CC-7044",
    ],
    [
      "APR-2190",
      "COT-1060",
      "whatsapp",
      "Rolamentos Ipê",
      "Rolamentos Ipê",
      428000,
      "22/12/2026",
      "Reposição urgente do rolamento da ponte rolante.",
      "A ponte permanece interditada.",
      "Confirmado o pedido dos rolamentos e mancais, no valor de R$ 4.280,00.",
      "aprovado",
      "alltech-maquinas",
      "Manutenção ponte rolante",
      "CC-2304",
    ],
    [
      "APR-2184",
      "COT-1040",
      "email",
      "manutencao.allservice@exemplo-alltech.local",
      "Vedações Litoral",
      312000,
      "21/12/2026",
      "Compra emergencial sem cadastro completo.",
      "A parada do compressor seria adiada.",
      "Não seguir com este fornecedor até o cadastro ser concluído.",
      "recusado",
      "allservice",
      "Parada de compressor",
      "CC-7012",
    ],
  ];

  for (const row of approvals) {
    const decided = row[10] !== "pendente";
    await query(
      `insert into approvals (
        id, scope, quote_id, channel, recipient, supplier, amount_cents, deadline, reason, refuse_consequence,
        draft_text, status, decision_by, decision_at, final_text, company_id, project, cost_center
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
      on conflict (id) do nothing`,
      [
        id(row[0]),
        scope,
        row[1] ? id(row[1]) : null,
        row[2],
        row[3],
        row[4],
        row[5],
        row[6],
        row[7],
        row[8],
        row[9],
        row[10],
        decided ? "Rotina de demonstração" : null,
        decided ? "2026-12-22T16:20:00.000Z" : null,
        decided ? row[9] : null,
        row[11] ? id(row[11]) : null,
        row[12],
        row[13],
      ],
    );
  }

  const orders: Array<[string, string | null, string, string, string, string, string, string, number, string, string | null, string]> = [
    ["PED-8821", "COT-1029", "PC-8821", "alltech-maquinas", "Hidráulica Costa Sul", "Retrofit prensa 400 t", "CC-2281", "Cilindro, mangueiras e manifold", 7624000, "bloqueado", "Cadastro do fornecedor vencido no Protheus.", "Atualizar cadastro antes de liberar o PC"],
    ["PED-8810", "COT-1071", "PC-8810", "allservice", "Bombas Serra Verde", "Troca de bomba de processo", "CC-7044", "Bomba 7,5 cv e acoplamento", 9840000, "bloqueado", "Valor acima da alçada, aguardando aprovação APR-2204.", "Aprovar o valor e liberar a emissão"],
    ["PED-8794", "COT-1042", "PC-8794", "robotica-matriz", "Metalúrgica Horizonte Ltda", "Linha de solda robótica", "CC-4102", "Servos, redutores e cabos", 4876000, "aguardando_emissao", null, "Emitir PC após aprovação do WhatsApp"],
    ["PED-8750", "COT-1060", "PC-8750", "alltech-maquinas", "Rolamentos Ipê", "Manutenção ponte rolante", "CC-2304", "Rolamentos e mancais", 428000, "emitido", null, "Acompanhar entrega no Alltrack"],
    ["PED-8766", "COT-1033", "PC-8766", "robotica-jaragua", "Usinagem Pampa", "Dispositivo de solda MIG", "CC-5120", "Base, pinos e buchas", 1935000, "aguardando_emissao", null, "Emitir PC após aprovação do e-mail"],
  ];

  for (const row of orders) {
    await query(
      `insert into orders (
        id, scope, quote_id, pc_number, company_id, supplier, project, cost_center, item_summary,
        total_cents, status, block_reason, next_action
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id) do nothing`,
      [id(row[0]), scope, row[1] ? id(row[1]) : null, row[2], id(row[3]), row[4], row[5], row[6], row[7], row[8], row[9], row[10], row[11]],
    );
  }

  const doubts: Array<[string, string | null, string | null, string, string, string, string, string, string]> = [
    ["DUV-301", "COT-1051", null, "robotica-matriz", "Automação Rio Claro", "Retrofit painel CLP", "CC-4090", "Fornecedor não confirmou prazo nem a revisão do módulo de expansão.", "2026-12-19T09:10:00.000Z"],
    ["DUV-302", "COT-1018", null, "alltech-tools", "Distribuidora Vale Norte", "Reposição de insertos", "CC-3308", "Proposta sem IPI, sem validade e sem marca do inserto.", "2026-12-18T14:40:00.000Z"],
    ["DUV-303", "COT-1074", null, "alltech-maquinas", "Chapas União", "Proteção de máquina", "CC-2310", "Espessura da chapa e prazo de corte ainda não foram confirmados.", "2026-12-20T08:05:00.000Z"],
    ["DUV-304", null, "PED-8821", "alltech-maquinas", "Hidráulica Costa Sul", "Retrofit prensa 400 t", "CC-2281", "Cadastro vencido impede a liberação do PC-8821.", "2026-12-17T11:30:00.000Z"],
  ];

  for (const row of doubts) {
    await query(
      `insert into doubts (
        id, scope, quote_id, order_id, company_id, supplier, project, cost_center, question, opened_at, status
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'aberta') on conflict (id) do nothing`,
      [id(row[0]), scope, row[1] ? id(row[1]) : null, row[2] ? id(row[2]) : null, id(row[3]), row[4], row[5], row[6], row[7], row[8]],
    );
  }

  const alltrack: Array<[string, string, string, string, string, string, string, string]> = [
    ["AT-510", "AT-510", "Entrega parcial dos servos da linha de solda", "Robótica Matriz", "Linha de solda robótica", "Metalúrgica Horizonte Ltda", "Em trânsito", "2 de 4 volumes saíram do fornecedor. Previsão de chegada 28/12."],
    ["AT-511", "AT-511", "Rolamentos da ponte rolante", "Alltech Máquinas", "Manutenção ponte rolante", "Rolamentos Ipê", "Aguardando coleta", "PC-8750 emitido. Coleta agendada para 24/12."],
    ["AT-512", "AT-512", "Cortina de luz da prensa", "Robótica Filial Jaraguá", "Adequação NR-12 prensa", "Elétrica Campos Gerais", "Sem proposta", "Visita feita. Alltrack aguarda o orçamento formal."],
    ["AT-513", "AT-513", "Juntas do compressor", "Allservice", "Parada de compressor", "Vedações Litoral", "Bloqueado", "Fornecedor sem cadastro. Compra não liberada."],
    ["AT-514", "AT-514", "Insertos de faceamento", "Alltech Tools", "Kit usinagem CNC", "Ferramentas Horizonte Sul", "Aguardando aprovação", "Estoque mínimo atingido. Depende do card APR-2203."],
  ];

  for (const row of alltrack) {
    await query(
      `insert into alltrack_items (
        id, scope, code, description, company, project, supplier, status, note, updated_at
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (id) do nothing`,
      [id(row[0]), scope, row[1], row[2], row[3], row[4], row[5], row[6], row[7], "2026-12-22T18:00:00.000Z"],
    );
  }

  const history: Array<[string, string, string, string, string, string | null, string]> = [
    ["HIS-1", "approval", "APR-2190", "aprovado", "Aprovação registrada e enviada para a fila da rotina.", "Confirmado o pedido dos rolamentos e mancais, no valor de R$ 4.280,00.", "2026-12-22T16:20:00.000Z"],
    ["HIS-2", "approval", "APR-2184", "recusado", "Compra recusada até o cadastro do fornecedor.", "Não seguir com este fornecedor até o cadastro ser concluído.", "2026-12-21T10:05:00.000Z"],
    ["HIS-3", "order", "PED-8750", "pc_emitido", "PC-8750 emitido para Rolamentos Ipê.", null, "2026-12-22T16:40:00.000Z"],
    ["HIS-4", "quote", "COT-1042", "cotacao_fechada", "Comparativo concluído. Horizonte ficou como melhor proposta.", null, "2026-12-22T11:15:00.000Z"],
    ["HIS-5", "doubt", "DUV-302", "duvida_aberta", "Dúvida aberta: proposta sem IPI, validade e marca.", null, "2026-12-18T14:40:00.000Z"],
  ];

  for (const row of history) {
    await query(
      `insert into history_events (
        id, scope, entity_type, entity_id, action, actor_name, actor_sub, detail, final_text, created_at
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (id) do nothing`,
      [id(row[0]), scope, row[1], id(row[2]), row[3], "Rotina de demonstração", "seed", row[4], row[5], row[6]],
    );
  }

  await query(
    `insert into pending_actions (id, scope, action_type, entity_type, entity_id, payload, status, created_at)
     values ($1,$2,'approve','approval',$3,$4,'pending',$5) on conflict (id) do nothing`,
    [
      id("ACT-2190"),
      scope,
      id("APR-2190"),
      JSON.stringify({ approvalId: "APR-2190", finalText: "Confirmado o pedido dos rolamentos e mancais, no valor de R$ 4.280,00." }),
      "2026-12-22T16:20:00.000Z",
    ],
  );

  await query(
    `insert into sync_meta (scope, last_sync_at, source, status, message)
     values ($1, $2, 'demonstracao', 'amostra', 'Dados de demonstração até a primeira sincronização da rotina.')
     on conflict (scope) do nothing`,
    [scope, "2026-12-22T18:00:00.000Z"],
  );
}
