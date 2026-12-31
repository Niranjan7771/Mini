import csv from '../../companies.csv?raw';
import { parseCompanies } from '../data/companies';
import { createSearch } from '../search/engine';

export const companies = parseCompanies(csv);
export const search = createSearch(companies);

export const STATES = [...new Set(companies.map((c) => c.state))].sort();
export const STATUSES = ['Active', 'Amalgamated', 'Strike Off', 'Under Liquidation'];

const nameCounts = new Map<string, number>();
for (const { name } of companies) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);

/** How many other companies are registered under exactly this name. */
export const othersWithName = (name: string) => (nameCounts.get(name) ?? 1) - 1;
