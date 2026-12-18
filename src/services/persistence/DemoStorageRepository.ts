import {
  DEFAULT_GLOBAL_FISCAL_REFERENCES,
  DEMO_CATALOG,
  DEMO_COMPANIES,
  DEMO_CUSTOMERS,
  DEMO_OBLIGATIONS,
  DEMO_TRANSACTIONS,
} from '../../data/demoSeed';
import { roundMoney } from '../../domain/money';
import {
  CatalogItem,
  Company,
  CompanyWorkspaceData,
  Customer,
  FinancialTransaction,
  FiscalObligation,
  FiscalParameters,
  GlobalFiscalReferenceDefaults,
  IrpfYearRecord,
  MasterAnnouncement,
  MasterPlatformUser,
  OpeningBalanceAuditEntry,
  PricingSimulation,
} from '../../types/domain';
import {
  applySettlementToTransaction,
  getTransactionPaidAmount,
  reverseSettlementOnTransaction,
} from '../financial/financialCalculationService';
import {
  AccountAccessStatus,
  DataRepository,
  PlatformOperationalStats,
  SettlementInput,
} from './DataRepository';
import {
  readWithLegacyMigration,
  STORAGE_KEYS,
  writeStorageValue,
} from './storageMigration';

const STORAGE_KEY = STORAGE_KEYS.DEMO_STORE;

interface DemoDatabaseSnapshot {
  companies: Company[];
  transactions: FinancialTransaction[];
  customers: Customer[];
  catalog: CatalogItem[];
  obligations: FiscalObligation[];
  pricingSimulations: PricingSimulation[];
  irpfRecordsByCompany: Record<string, Record<number, IrpfYearRecord>>;
  masterUsers: MasterPlatformUser[];
  masterAnnouncements: MasterAnnouncement[];
  globalFiscalDefaults: GlobalFiscalReferenceDefaults;
}

const INITIAL_MASTER_USERS: MasterPlatformUser[] = [
  {
    id: 'usr-demo-01',
    name: 'Clara Mendes',
    email: 'clara.mendes@demonstracao.mei',
    accessStatus: 'ativo',
    companiesCount: 1,
    createdAt: '2026-12-01',
    lastActiveAt: '2026-12-18',
  },
  {
    id: 'usr-demo-02',
    name: 'Rafael Oliveira',
    email: 'rafael.oliveira@exemplo.mei',
    accessStatus: 'ativo',
    companiesCount: 1,
    createdAt: '2026-11-22',
    lastActiveAt: '2026-12-16',
  },
  {
    id: 'usr-demo-03',
    name: 'Juliana Costa',
    email: 'juliana.costa@exemplo.mei',
    accessStatus: 'convidado',
    companiesCount: 0,
    createdAt: '2026-12-14',
    lastActiveAt: '2026-12-14',
  },
];

const INITIAL_MASTER_ANNOUNCEMENTS: MasterAnnouncement[] = [
  {
    id: 'ann-demo-01',
    title: 'Parâmetros fiscais configuráveis por exercício',
    message:
      'Revise os limites de referência em Configurações > Parâmetros fiscais assim que houver publicação oficial para o próximo exercício.',
    audience: 'todos',
    active: true,
    publishedAt: '2026-12-10',
  },
  {
    id: 'ann-demo-02',
    title: 'Novo módulo de apoio à organização do IRPF',
    message:
      'Agora é possível consolidar receitas, despesas, retiradas e checklists anuais em Fiscal e Tributário > IRPF.',
    audience: 'ativos',
    active: true,
    publishedAt: '2026-12-15',
  },
];

function generateId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

function createInitialSnapshot(): DemoDatabaseSnapshot {
  return {
    companies: structuredClone(DEMO_COMPANIES),
    transactions: structuredClone(DEMO_TRANSACTIONS),
    customers: structuredClone(DEMO_CUSTOMERS),
    catalog: structuredClone(DEMO_CATALOG),
    obligations: structuredClone(DEMO_OBLIGATIONS),
    pricingSimulations: [],
    irpfRecordsByCompany: {},
    masterUsers: structuredClone(INITIAL_MASTER_USERS),
    masterAnnouncements: structuredClone(INITIAL_MASTER_ANNOUNCEMENTS),
    globalFiscalDefaults: structuredClone(DEFAULT_GLOBAL_FISCAL_REFERENCES),
  };
}

export class DemoStorageRepository implements DataRepository {
  readonly providerName = 'demo-local-storage' as const;

  async getAccountStatus(): Promise<AccountAccessStatus> {
    return { accessStatus: 'ativo', isMaster: false };
  }

  private readStore(): DemoDatabaseSnapshot {
    try {
      const raw = readWithLegacyMigration(STORAGE_KEY);
      if (!raw) {
        const initial = createInitialSnapshot();
        this.writeStore(initial);
        return initial;
      }
      const parsed = JSON.parse(raw) as Partial<DemoDatabaseSnapshot>;
      if (!Array.isArray(parsed.companies) || parsed.companies.length === 0) {
        const initial = createInitialSnapshot();
        this.writeStore(initial);
        return initial;
      }
      const normalizedCompanies = parsed.companies.map((c) => {
        if (c.preferences?.supportChannelContact === 'suporte@neodigital.com.br') {
          return {
            ...c,
            preferences: {
              ...c.preferences,
              supportChannelLabel:
                c.preferences.supportChannelLabel === 'Suporte NeoDigital'
                  ? 'Suporte NEO MEI'
                  : c.preferences.supportChannelLabel,
              supportChannelContact: 'neomeioficial@gmail.com',
            },
          };
        }
        return c;
      });
      return {
        companies: normalizedCompanies,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        customers: Array.isArray(parsed.customers) ? parsed.customers : [],
        catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
        obligations: Array.isArray(parsed.obligations) ? parsed.obligations : [],
        pricingSimulations: Array.isArray(parsed.pricingSimulations)
          ? parsed.pricingSimulations
          : [],
        irpfRecordsByCompany:
          parsed.irpfRecordsByCompany && typeof parsed.irpfRecordsByCompany === 'object'
            ? parsed.irpfRecordsByCompany
            : {},
        masterUsers:
          Array.isArray(parsed.masterUsers) && parsed.masterUsers.length > 0
            ? parsed.masterUsers
            : structuredClone(INITIAL_MASTER_USERS),
        masterAnnouncements: Array.isArray(parsed.masterAnnouncements)
          ? parsed.masterAnnouncements
          : structuredClone(INITIAL_MASTER_ANNOUNCEMENTS),
        globalFiscalDefaults:
          parsed.globalFiscalDefaults ?? structuredClone(DEFAULT_GLOBAL_FISCAL_REFERENCES),
      };
    } catch {
      const initial = createInitialSnapshot();
      this.writeStore(initial);
      return initial;
    }
  }

  private writeStore(snapshot: DemoDatabaseSnapshot): void {
    writeStorageValue(STORAGE_KEY, JSON.stringify(snapshot));
  }

  async listCompanies(): Promise<Company[]> {
    return this.readStore().companies;
  }

  async getCompanyWorkspace(companyId: string): Promise<CompanyWorkspaceData | null> {
    const db = this.readStore();
    const company = db.companies.find((c) => c.id === companyId);
    if (!company) return null;

    return {
      company,
      transactions: db.transactions
        .filter((t) => t.companyId === companyId)
        .sort((a, b) => b.date.localeCompare(a.date)),
      customers: db.customers
        .filter((c) => c.companyId === companyId)
        .sort((a, b) => a.name.localeCompare(b.name)),
      catalog: db.catalog
        .filter((item) => item.companyId === companyId)
        .sort((a, b) => a.name.localeCompare(b.name)),
      obligations: db.obligations
        .filter((o) => o.companyId === companyId)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      pricingSimulations: db.pricingSimulations
        .filter((s) => s.companyId === companyId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      irpfRecords: db.irpfRecordsByCompany[companyId] ?? {},
    };
  }

  async createCompany(
    input: Omit<Company, 'id' | 'createdAt'>,
    _idempotencyKey?: string
  ): Promise<Company> {
    const db = this.readStore();
    const createdAt = new Date().toISOString().slice(0, 10);
    const refYear = input.fiscalParameters.referenceYear;
    const created: Company = {
      ...input,
      id: generateId('comp'),
      createdAt,
      fiscalParametersByYear: {
        ...(input.fiscalParametersByYear ?? {}),
        [refYear]: input.fiscalParameters,
      },
    };
    db.companies.unshift(created);
    this.writeStore(db);
    return created;
  }

  async updateCompany(companyId: string, patch: Partial<Company>): Promise<Company> {
    const db = this.readStore();
    const idx = db.companies.findIndex((c) => c.id === companyId);
    if (idx === -1) throw new Error('Empresa não encontrada.');
    db.companies[idx] = { ...db.companies[idx], ...patch, id: companyId };
    this.writeStore(db);
    return db.companies[idx];
  }

  async updateOpeningBalance(
    companyId: string,
    newBalance: number,
    referenceDate: string,
    reason: string,
    _idempotencyKey?: string
  ): Promise<Company> {
    const db = this.readStore();
    const idx = db.companies.findIndex((c) => c.id === companyId);
    if (idx === -1) throw new Error('Empresa não encontrada.');
    const current = db.companies[idx];
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      throw new Error('Informe uma justificativa de pelo menos 3 caracteres.');
    }
    const entry: OpeningBalanceAuditEntry = {
      id: generateId('ob'),
      previousBalance: roundMoney(current.openingBalance),
      newBalance: roundMoney(newBalance),
      referenceDate: referenceDate.slice(0, 10),
      reason: cleanReason,
      changedAt: new Date().toISOString(),
    };
    db.companies[idx] = {
      ...current,
      openingBalance: roundMoney(newBalance),
      openingBalanceDate: referenceDate.slice(0, 10),
      openingBalanceHistory: [entry, ...(current.openingBalanceHistory ?? [])],
    };
    this.writeStore(db);
    return db.companies[idx];
  }

  async deleteCompany(companyId: string, _reason?: string): Promise<void> {
    const db = this.readStore();
    db.companies = db.companies.filter((c) => c.id !== companyId);
    db.transactions = db.transactions.filter((t) => t.companyId !== companyId);
    db.customers = db.customers.filter((c) => c.companyId !== companyId);
    db.catalog = db.catalog.filter((i) => i.companyId !== companyId);
    db.obligations = db.obligations.filter((o) => o.companyId !== companyId);
    db.pricingSimulations = db.pricingSimulations.filter((s) => s.companyId !== companyId);
    delete db.irpfRecordsByCompany[companyId];
    this.writeStore(db);
  }

  async updateFiscalParameters(companyId: string, params: FiscalParameters): Promise<Company> {
    return this.updateFiscalParametersForYear(companyId, params.referenceYear, params);
  }

  async updateFiscalParametersForYear(
    companyId: string,
    year: number,
    params: FiscalParameters
  ): Promise<Company> {
    const db = this.readStore();
    const idx = db.companies.findIndex((c) => c.id === companyId);
    if (idx === -1) throw new Error('Empresa não encontrada.');

    const updatedParams: FiscalParameters = {
      ...params,
      referenceYear: year,
      lastUpdatedAt: new Date().toISOString().slice(0, 10),
    };

    const current = db.companies[idx];
    const nextByYear = {
      ...(current.fiscalParametersByYear ?? {}),
      [year]: updatedParams,
    };

    db.companies[idx] = {
      ...current,
      fiscalParameters:
        current.fiscalParameters.referenceYear === year ? updatedParams : current.fiscalParameters,
      fiscalParametersByYear: nextByYear,
    };

    this.writeStore(db);
    return db.companies[idx];
  }

  async addTransaction(
    companyId: string,
    tx: Omit<FinancialTransaction, 'id' | 'companyId'>,
    _idempotencyKey?: string
  ): Promise<FinancialTransaction> {
    const db = this.readStore();
    const created: FinancialTransaction = {
      ...tx,
      id: generateId('tx'),
      companyId,
    };
    db.transactions.unshift(created);
    this.writeStore(db);
    return created;
  }

  async addTransactionsBatch(
    companyId: string,
    txs: Omit<FinancialTransaction, 'id' | 'companyId'>[],
    _idempotencyKey?: string
  ): Promise<FinancialTransaction[]> {
    const db = this.readStore();
    const existingKeys = new Set(
      db.transactions
        .filter((t) => t.companyId === companyId && t.status !== 'cancelado' && t.recurrence?.recurrenceKey)
        .map((t) => t.recurrence!.recurrenceKey)
    );
    const createdList: FinancialTransaction[] = [];
    for (const tx of txs) {
      const key = tx.recurrence?.recurrenceKey;
      if (key && existingKeys.has(key)) continue;
      if (key) existingKeys.add(key);
      createdList.push({
        ...tx,
        id: generateId('tx'),
        companyId,
      });
    }
    db.transactions = [...createdList, ...db.transactions];
    this.writeStore(db);
    return createdList;
  }

  async updateTransaction(
    companyId: string,
    txId: string,
    patch: Partial<FinancialTransaction>,
    _idempotencyKey?: string
  ): Promise<FinancialTransaction> {
    const db = this.readStore();
    const idx = db.transactions.findIndex((t) => t.id === txId && t.companyId === companyId);
    if (idx === -1) throw new Error('Lançamento não encontrado.');
    db.transactions[idx] = { ...db.transactions[idx], ...patch, id: txId, companyId };
    this.writeStore(db);
    return db.transactions[idx];
  }

  async recordTransactionSettlement(
    companyId: string,
    txId: string,
    input: SettlementInput,
    _idempotencyKey?: string
  ): Promise<FinancialTransaction> {
    const db = this.readStore();
    const idx = db.transactions.findIndex((t) => t.id === txId && t.companyId === companyId);
    if (idx === -1) throw new Error('Lançamento não encontrado.');
    const updated = applySettlementToTransaction(db.transactions[idx], input);
    db.transactions[idx] = updated;
    this.writeStore(db);
    return updated;
  }

  async reverseTransactionSettlement(
    companyId: string,
    txId: string,
    settlementId: string,
    reason: string,
    reversalDate?: string,
    _idempotencyKey?: string
  ): Promise<FinancialTransaction> {
    const db = this.readStore();
    const idx = db.transactions.findIndex((t) => t.id === txId && t.companyId === companyId);
    if (idx === -1) throw new Error('Lançamento não encontrado.');
    const updated = reverseSettlementOnTransaction(
      db.transactions[idx],
      settlementId,
      reason,
      reversalDate || new Date().toISOString().slice(0, 10)
    );
    db.transactions[idx] = updated;
    this.writeStore(db);
    return updated;
  }

  async cancelTransaction(
    companyId: string,
    txId: string,
    reason: string,
    _idempotencyKey?: string
  ): Promise<FinancialTransaction> {
    const db = this.readStore();
    const idx = db.transactions.findIndex((t) => t.id === txId && t.companyId === companyId);
    if (idx === -1) throw new Error('Lançamento não encontrado.');
    const target = db.transactions[idx];
    if (getTransactionPaidAmount(target) > 0) {
      throw new Error('Estorne todas as baixas ativas antes de cancelar este lançamento.');
    }
    const cleanReason = reason.trim() || 'Cancelado pelo usuário';
    db.transactions[idx] = {
      ...target,
      status: 'cancelado',
      settlementDate: undefined,
      cancelledAt: new Date().toISOString().slice(0, 10),
      cancellationReason: cleanReason,
    };
    this.writeStore(db);
    return db.transactions[idx];
  }

  async deleteTransaction(companyId: string, txId: string): Promise<void> {
    const db = this.readStore();
    const target = db.transactions.find((t) => t.id === txId && t.companyId === companyId);
    if (target && (target.settlements?.length ?? 0) > 0) {
      throw new Error(
        'Não é permitido excluir lançamento com histórico de baixas ou estornos. Estorne e cancele para preservar a auditoria.'
      );
    }
    db.transactions = db.transactions.filter((t) => !(t.id === txId && t.companyId === companyId));
    this.writeStore(db);
  }

  async addCustomer(
    companyId: string,
    customer: Omit<Customer, 'id' | 'companyId' | 'createdAt'>
  ): Promise<Customer> {
    const db = this.readStore();
    const created: Customer = {
      ...customer,
      id: generateId('cust'),
      companyId,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    db.customers.unshift(created);
    this.writeStore(db);
    return created;
  }

  async updateCustomer(
    companyId: string,
    customerId: string,
    patch: Partial<Customer>
  ): Promise<Customer> {
    const db = this.readStore();
    const idx = db.customers.findIndex((c) => c.id === customerId && c.companyId === companyId);
    if (idx === -1) throw new Error('Cliente não encontrado.');
    db.customers[idx] = { ...db.customers[idx], ...patch, id: customerId, companyId };
    this.writeStore(db);
    return db.customers[idx];
  }

  async deleteCustomer(companyId: string, customerId: string): Promise<void> {
    const db = this.readStore();
    db.customers = db.customers.filter((c) => !(c.id === customerId && c.companyId === companyId));
    this.writeStore(db);
  }

  async addCatalogItem(
    companyId: string,
    item: Omit<CatalogItem, 'id' | 'companyId'>
  ): Promise<CatalogItem> {
    const db = this.readStore();
    const created: CatalogItem = {
      ...item,
      id: generateId('cat'),
      companyId,
    };
    db.catalog.unshift(created);
    this.writeStore(db);
    return created;
  }

  async updateCatalogItem(
    companyId: string,
    itemId: string,
    patch: Partial<CatalogItem>
  ): Promise<CatalogItem> {
    const db = this.readStore();
    const idx = db.catalog.findIndex((i) => i.id === itemId && i.companyId === companyId);
    if (idx === -1) throw new Error('Item do catálogo não encontrado.');
    db.catalog[idx] = { ...db.catalog[idx], ...patch, id: itemId, companyId };
    this.writeStore(db);
    return db.catalog[idx];
  }

  async deleteCatalogItem(companyId: string, itemId: string): Promise<void> {
    const db = this.readStore();
    db.catalog = db.catalog.filter((i) => !(i.id === itemId && i.companyId === companyId));
    this.writeStore(db);
  }

  async addPricingSimulation(
    companyId: string,
    simulation: Omit<PricingSimulation, 'id' | 'companyId' | 'createdAt'>
  ): Promise<PricingSimulation> {
    const db = this.readStore();
    const created: PricingSimulation = {
      ...simulation,
      id: generateId('sim'),
      companyId,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    db.pricingSimulations.unshift(created);
    this.writeStore(db);
    return created;
  }

  async deletePricingSimulation(companyId: string, simulationId: string): Promise<void> {
    const db = this.readStore();
    db.pricingSimulations = db.pricingSimulations.filter(
      (s) => !(s.id === simulationId && s.companyId === companyId)
    );
    this.writeStore(db);
  }

  async addObligation(
    companyId: string,
    obligation: Omit<FiscalObligation, 'id' | 'companyId'>
  ): Promise<FiscalObligation> {
    const db = this.readStore();
    const created: FiscalObligation = {
      ...obligation,
      id: generateId('obl'),
      companyId,
    };
    db.obligations.push(created);
    this.writeStore(db);
    return created;
  }

  async updateObligation(
    companyId: string,
    obligationId: string,
    patch: Partial<FiscalObligation>
  ): Promise<FiscalObligation> {
    const db = this.readStore();
    const idx = db.obligations.findIndex((o) => o.id === obligationId && o.companyId === companyId);
    if (idx === -1) throw new Error('Obrigação fiscal não encontrada.');
    db.obligations[idx] = { ...db.obligations[idx], ...patch, id: obligationId, companyId };
    this.writeStore(db);
    return db.obligations[idx];
  }

  async saveIrpfRecord(companyId: string, record: IrpfYearRecord): Promise<IrpfYearRecord> {
    const db = this.readStore();
    const updated: IrpfYearRecord = {
      ...record,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    db.irpfRecordsByCompany[companyId] = {
      ...(db.irpfRecordsByCompany[companyId] ?? {}),
      [record.year]: updated,
    };
    this.writeStore(db);
    return updated;
  }

  async getGlobalFiscalDefaults(): Promise<GlobalFiscalReferenceDefaults> {
    return this.readStore().globalFiscalDefaults;
  }

  async updateGlobalFiscalDefaults(
    defaults: GlobalFiscalReferenceDefaults
  ): Promise<GlobalFiscalReferenceDefaults> {
    const db = this.readStore();
    db.globalFiscalDefaults = {
      ...defaults,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    this.writeStore(db);
    return db.globalFiscalDefaults;
  }

  async listMasterUsers(): Promise<MasterPlatformUser[]> {
    return this.readStore().masterUsers;
  }

  async updateMasterUserStatus(
    userId: string,
    accessStatus: MasterPlatformUser['accessStatus']
  ): Promise<MasterPlatformUser> {
    const db = this.readStore();
    const idx = db.masterUsers.findIndex((u) => u.id === userId);
    if (idx === -1) throw new Error('Usuário não encontrado.');
    db.masterUsers[idx] = { ...db.masterUsers[idx], accessStatus };
    this.writeStore(db);
    return db.masterUsers[idx];
  }

  async listMasterAnnouncements(): Promise<MasterAnnouncement[]> {
    return this.readStore().masterAnnouncements;
  }

  async createMasterAnnouncement(
    announcement: Omit<MasterAnnouncement, 'id' | 'publishedAt'>
  ): Promise<MasterAnnouncement> {
    const db = this.readStore();
    const created: MasterAnnouncement = {
      ...announcement,
      id: generateId('ann'),
      publishedAt: new Date().toISOString().slice(0, 10),
    };
    db.masterAnnouncements.unshift(created);
    this.writeStore(db);
    return created;
  }

  async toggleMasterAnnouncement(id: string, active: boolean): Promise<MasterAnnouncement> {
    const db = this.readStore();
    const idx = db.masterAnnouncements.findIndex((a) => a.id === id);
    if (idx === -1) throw new Error('Comunicado não encontrado.');
    db.masterAnnouncements[idx] = { ...db.masterAnnouncements[idx], active };
    this.writeStore(db);
    return db.masterAnnouncements[idx];
  }

  async getPlatformAggregateStats(): Promise<PlatformOperationalStats> {
    const db = this.readStore();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

    return {
      totalUsers: db.masterUsers.length,
      activeUsers: db.masterUsers.filter((u) => u.accessStatus === 'ativo').length,
      suspendedUsers: db.masterUsers.filter((u) => u.accessStatus === 'suspenso').length,
      newSignups30d: db.masterUsers.filter((u) => u.createdAt >= thirtyDaysAgo).length,
      totalCompanies: db.companies.length,
      activeCompanies: db.companies.filter((c) => c.status === 'ativa').length,
      activeAnnouncements: db.masterAnnouncements.filter((a) => a.active).length,
    };
  }

  async resetDemoData(): Promise<void> {
    const initial = createInitialSnapshot();
    this.writeStore(initial);
  }
}
