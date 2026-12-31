export interface Company {
  companyNumber: string;
  name: string;
  oldName: string | null;
  state: string;
  /** ISO date, YYYY-MM-DD */
  incorporated: string;
  status: string;
  paidUpCapitalInr: number;
}

const HEADER = 'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr';

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (line[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(cell); cell = ''; }
    else cell += ch;
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

/** Parses companies.csv. Throws on a malformed file rather than searching bad data. */
export function parseCompanies(csv: string): Company[] {
  const [header, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (header !== HEADER) throw new Error(`Unexpected CSV header: ${header}`);
  return lines.map((line, i) => {
    const cells = splitCsvLine(line);
    const [companyNumber, name, oldName, state, incorporated, status, capital] = cells;
    if (cells.length !== 7 || !companyNumber || !name || !state || !incorporated || !status || !capital) {
      throw new Error(`Bad CSV row ${i + 2}: ${line}`);
    }
    return {
      companyNumber, name, oldName: oldName || null, state, incorporated, status,
      paidUpCapitalInr: Number(capital),
    };
  });
}
