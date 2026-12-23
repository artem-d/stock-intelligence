export interface PMIRanking {
  month: string;
  year: number;
  category: 'Growth' | 'Contraction';
  rank: number;
  industry: string;
}

export const RAW_PMI_DATA: PMIRanking[] = [
  // February 2026
  { month: 'February', year: 2026, category: 'Growth', rank: 1, industry: 'Printing & Related Support Activities' },
  { month: 'February', year: 2026, category: 'Growth', rank: 2, industry: 'Textile Mills' },
  { month: 'February', year: 2026, category: 'Growth', rank: 3, industry: 'Primary Metals' },
  { month: 'February', year: 2026, category: 'Growth', rank: 4, industry: 'Nonmetallic Mineral Products' },
  { month: 'February', year: 2026, category: 'Growth', rank: 5, industry: 'Chemical Products' },
  { month: 'February', year: 2026, category: 'Growth', rank: 6, industry: 'Machinery' },
  { month: 'February', year: 2026, category: 'Growth', rank: 7, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'February', year: 2026, category: 'Growth', rank: 8, industry: 'Fabricated Metal Products' },
  { month: 'February', year: 2026, category: 'Growth', rank: 9, industry: 'Transportation Equipment' },
  { month: 'February', year: 2026, category: 'Growth', rank: 10, industry: 'Plastics & Rubber Products' },
  { month: 'February', year: 2026, category: 'Growth', rank: 11, industry: 'Miscellaneous Manufacturing' },
  { month: 'February', year: 2026, category: 'Growth', rank: 12, industry: 'Computer & Electronic Products' },
  { month: 'February', year: 2026, category: 'Contraction', rank: 1, industry: 'Apparel, Leather & Allied Products' },
  { month: 'February', year: 2026, category: 'Contraction', rank: 2, industry: 'Furniture & Related Products' },
  { month: 'February', year: 2026, category: 'Contraction', rank: 3, industry: 'Petroleum & Coal Products' },
  { month: 'February', year: 2026, category: 'Contraction', rank: 4, industry: 'Wood Products' },
  { month: 'February', year: 2026, category: 'Contraction', rank: 5, industry: 'Food, Beverage & Tobacco Products' },
  
  // January 2026
  { month: 'January', year: 2026, category: 'Growth', rank: 1, industry: 'Printing & Related Support Activities' },
  { month: 'January', year: 2026, category: 'Growth', rank: 2, industry: 'Apparel, Leather & Allied Products' },
  { month: 'January', year: 2026, category: 'Growth', rank: 3, industry: 'Fabricated Metal Products' },
  { month: 'January', year: 2026, category: 'Growth', rank: 4, industry: 'Primary Metals' },
  { month: 'January', year: 2026, category: 'Growth', rank: 5, industry: 'Transportation Equipment' },
  { month: 'January', year: 2026, category: 'Growth', rank: 6, industry: 'Machinery' },
  { month: 'January', year: 2026, category: 'Growth', rank: 7, industry: 'Chemical Products' },
  { month: 'January', year: 2026, category: 'Growth', rank: 8, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'January', year: 2026, category: 'Growth', rank: 9, industry: 'Computer & Electronic Products' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 1, industry: 'Textile Mills' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 2, industry: 'Wood Products' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 3, industry: 'Nonmetallic Mineral Products' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 4, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 5, industry: 'Petroleum & Coal Products' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 6, industry: 'Plastics & Rubber Products' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 7, industry: 'Furniture & Related Products' },
  { month: 'January', year: 2026, category: 'Contraction', rank: 8, industry: 'Miscellaneous Manufacturing' },

  // December 2025
  { month: 'December', year: 2025, category: 'Growth', rank: 1, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'December', year: 2025, category: 'Growth', rank: 2, industry: 'Computer & Electronic Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 1, industry: 'Apparel, Leather & Allied Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 2, industry: 'Wood Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 3, industry: 'Textile Mills' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 4, industry: 'Paper Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 5, industry: 'Chemical Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 6, industry: 'Printing & Related Support Activities' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 7, industry: 'Nonmetallic Mineral Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 8, industry: 'Petroleum & Coal Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 9, industry: 'Primary Metals' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 10, industry: 'Miscellaneous Manufacturing' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 11, industry: 'Plastics & Rubber Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 12, industry: 'Fabricated Metal Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 13, industry: 'Machinery' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 14, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'December', year: 2025, category: 'Contraction', rank: 15, industry: 'Transportation Equipment' },

  // November 2025
  { month: 'November', year: 2025, category: 'Growth', rank: 1, industry: 'Computer & Electronic Products' },
  { month: 'November', year: 2025, category: 'Growth', rank: 2, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'November', year: 2025, category: 'Growth', rank: 3, industry: 'Miscellaneous Manufacturing' },
  { month: 'November', year: 2025, category: 'Growth', rank: 4, industry: 'Machinery' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 1, industry: 'Apparel, Leather & Allied Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 2, industry: 'Wood Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 3, industry: 'Paper Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 4, industry: 'Textile Mills' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 5, industry: 'Fabricated Metal Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 6, industry: 'Petroleum & Coal Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 7, industry: 'Chemical Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 8, industry: 'Nonmetallic Mineral Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 9, industry: 'Furniture & Related Products' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 10, industry: 'Transportation Equipment' },
  { month: 'November', year: 2025, category: 'Contraction', rank: 11, industry: 'Plastics & Rubber Products' },

  // October 2025
  { month: 'October', year: 2025, category: 'Growth', rank: 1, industry: 'Primary Metals' },
  { month: 'October', year: 2025, category: 'Growth', rank: 2, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'October', year: 2025, category: 'Growth', rank: 3, industry: 'Transportation Equipment' },
  { month: 'October', year: 2025, category: 'Growth', rank: 4, industry: 'Plastics & Rubber Products' },
  { month: 'October', year: 2025, category: 'Growth', rank: 5, industry: 'Fabricated Metal Products' },
  { month: 'October', year: 2025, category: 'Growth', rank: 6, industry: 'Nonmetallic Mineral Products' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 1, industry: 'Textile Mills' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 2, industry: 'Apparel, Leather & Allied Products' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 3, industry: 'Furniture & Related Products' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 4, industry: 'Paper Products' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 5, industry: 'Printing & Related Support Activities' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 6, industry: 'Wood Products' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 7, industry: 'Petroleum & Coal Products' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 8, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 9, industry: 'Chemical Products' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 10, industry: 'Machinery' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 11, industry: 'Miscellaneous Manufacturing' },
  { month: 'October', year: 2025, category: 'Contraction', rank: 12, industry: 'Computer & Electronic Products' },

  // September 2025
  { month: 'September', year: 2025, category: 'Growth', rank: 1, industry: 'Petroleum & Coal Products' },
  { month: 'September', year: 2025, category: 'Growth', rank: 2, industry: 'Primary Metals' },
  { month: 'September', year: 2025, category: 'Growth', rank: 3, industry: 'Textile Mills' },
  { month: 'September', year: 2025, category: 'Growth', rank: 4, industry: 'Fabricated Metal Products' },
  { month: 'September', year: 2025, category: 'Growth', rank: 5, industry: 'Miscellaneous Manufacturing' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 1, industry: 'Wood Products' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 2, industry: 'Apparel, Leather & Allied Products' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 3, industry: 'Plastics & Rubber Products' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 4, industry: 'Paper Products' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 5, industry: 'Furniture & Related Products' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 6, industry: 'Chemical Products' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 7, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 8, industry: 'Transportation Equipment' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 9, industry: 'Nonmetallic Mineral Products' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 10, industry: 'Machinery' },
  { month: 'September', year: 2025, category: 'Contraction', rank: 11, industry: 'Computer & Electronic Products' },

  // August 2025
  { month: 'August', year: 2025, category: 'Growth', rank: 1, industry: 'Textile Mills' },
  { month: 'August', year: 2025, category: 'Growth', rank: 2, industry: 'Apparel, Leather & Allied Products' },
  { month: 'August', year: 2025, category: 'Growth', rank: 3, industry: 'Nonmetallic Mineral Products' },
  { month: 'August', year: 2025, category: 'Growth', rank: 4, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'August', year: 2025, category: 'Growth', rank: 5, industry: 'Petroleum & Coal Products' },
  { month: 'August', year: 2025, category: 'Growth', rank: 6, industry: 'Miscellaneous Manufacturing' },
  { month: 'August', year: 2025, category: 'Growth', rank: 7, industry: 'Primary Metals' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 1, industry: 'Paper Products' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 2, industry: 'Wood Products' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 3, industry: 'Plastics & Rubber Products' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 4, industry: 'Transportation Equipment' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 5, industry: 'Furniture & Related Products' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 6, industry: 'Machinery' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 7, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 8, industry: 'Computer & Electronic Products' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 9, industry: 'Chemical Products' },
  { month: 'August', year: 2025, category: 'Contraction', rank: 10, industry: 'Fabricated Metal Products' },

  // July 2025
  { month: 'July', year: 2025, category: 'Growth', rank: 1, industry: 'Apparel, Leather & Allied Products' },
  { month: 'July', year: 2025, category: 'Growth', rank: 2, industry: 'Plastics & Rubber Products' },
  { month: 'July', year: 2025, category: 'Growth', rank: 3, industry: 'Nonmetallic Mineral Products' },
  { month: 'July', year: 2025, category: 'Growth', rank: 4, industry: 'Textile Mills' },
  { month: 'July', year: 2025, category: 'Growth', rank: 5, industry: 'Miscellaneous Manufacturing' },
  { month: 'July', year: 2025, category: 'Growth', rank: 6, industry: 'Furniture & Related Products' },
  { month: 'July', year: 2025, category: 'Growth', rank: 7, industry: 'Primary Metals' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 1, industry: 'Printing & Related Support Activities' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 2, industry: 'Paper Products' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 3, industry: 'Chemical Products' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 4, industry: 'Machinery' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 5, industry: 'Wood Products' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 6, industry: 'Fabricated Metal Products' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 7, industry: 'Computer & Electronic Products' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 8, industry: 'Transportation Equipment' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 9, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'July', year: 2025, category: 'Contraction', rank: 10, industry: 'Food, Beverage & Tobacco Products' },

  // June 2025
  { month: 'June', year: 2025, category: 'Growth', rank: 1, industry: 'Apparel, Leather & Allied Products' },
  { month: 'June', year: 2025, category: 'Growth', rank: 2, industry: 'Petroleum & Coal Products' },
  { month: 'June', year: 2025, category: 'Growth', rank: 3, industry: 'Nonmetallic Mineral Products' },
  { month: 'June', year: 2025, category: 'Growth', rank: 4, industry: 'Miscellaneous Manufacturing' },
  { month: 'June', year: 2025, category: 'Growth', rank: 5, industry: 'Furniture & Related Products' },
  { month: 'June', year: 2025, category: 'Growth', rank: 6, industry: 'Computer & Electronic Products' },
  { month: 'June', year: 2025, category: 'Growth', rank: 7, industry: 'Machinery' },
  { month: 'June', year: 2025, category: 'Growth', rank: 8, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'June', year: 2025, category: 'Growth', rank: 9, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'June', year: 2025, category: 'Contraction', rank: 1, industry: 'Textile Mills' },
  { month: 'June', year: 2025, category: 'Contraction', rank: 2, industry: 'Wood Products' },
  { month: 'June', year: 2025, category: 'Contraction', rank: 3, industry: 'Paper Products' },
  { month: 'June', year: 2025, category: 'Contraction', rank: 4, industry: 'Chemical Products' },
  { month: 'June', year: 2025, category: 'Contraction', rank: 5, industry: 'Transportation Equipment' },
  { month: 'June', year: 2025, category: 'Contraction', rank: 6, industry: 'Fabricated Metal Products' },

  // May 2025
  { month: 'May', year: 2025, category: 'Growth', rank: 1, industry: 'Plastics & Rubber Products' },
  { month: 'May', year: 2025, category: 'Growth', rank: 2, industry: 'Nonmetallic Mineral Products' },
  { month: 'May', year: 2025, category: 'Growth', rank: 3, industry: 'Petroleum & Coal Products' },
  { month: 'May', year: 2025, category: 'Growth', rank: 4, industry: 'Furniture & Related Products' },
  { month: 'May', year: 2025, category: 'Growth', rank: 5, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'May', year: 2025, category: 'Growth', rank: 6, industry: 'Fabricated Metal Products' },
  { month: 'May', year: 2025, category: 'Growth', rank: 7, industry: 'Machinery' },
  { month: 'May', year: 2025, category: 'Contraction', rank: 1, industry: 'Paper Products' },
  { month: 'May', year: 2025, category: 'Contraction', rank: 2, industry: 'Wood Products' },
  { month: 'May', year: 2025, category: 'Contraction', rank: 3, industry: 'Printing & Related Support Activities' },
  { month: 'May', year: 2025, category: 'Contraction', rank: 4, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'May', year: 2025, category: 'Contraction', rank: 5, industry: 'Transportation Equipment' },
  { month: 'May', year: 2025, category: 'Contraction', rank: 6, industry: 'Chemical Products' },
  { month: 'May', year: 2025, category: 'Contraction', rank: 7, industry: 'Primary Metals' },

  // April 2025
  { month: 'April', year: 2025, category: 'Growth', rank: 1, industry: 'Apparel, Leather & Allied Products' },
  { month: 'April', year: 2025, category: 'Growth', rank: 2, industry: 'Petroleum & Coal Products' },
  { month: 'April', year: 2025, category: 'Growth', rank: 3, industry: 'Plastics & Rubber Products' },
  { month: 'April', year: 2025, category: 'Growth', rank: 4, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'April', year: 2025, category: 'Growth', rank: 5, industry: 'Textile Mills' },
  { month: 'April', year: 2025, category: 'Growth', rank: 6, industry: 'Computer & Electronic Products' },
  { month: 'April', year: 2025, category: 'Growth', rank: 7, industry: 'Nonmetallic Mineral Products' },
  { month: 'April', year: 2025, category: 'Growth', rank: 8, industry: 'Miscellaneous Manufacturing' },
  { month: 'April', year: 2025, category: 'Growth', rank: 9, industry: 'Machinery' },
  { month: 'April', year: 2025, category: 'Growth', rank: 10, industry: 'Chemical Products' },
  { month: 'April', year: 2025, category: 'Growth', rank: 11, industry: 'Primary Metals' },
  { month: 'April', year: 2025, category: 'Contraction', rank: 1, industry: 'Wood Products' },
  { month: 'April', year: 2025, category: 'Contraction', rank: 2, industry: 'Furniture & Related Products' },
  { month: 'April', year: 2025, category: 'Contraction', rank: 3, industry: 'Paper Products' },
  { month: 'April', year: 2025, category: 'Contraction', rank: 4, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'April', year: 2025, category: 'Contraction', rank: 5, industry: 'Transportation Equipment' },
  { month: 'April', year: 2025, category: 'Contraction', rank: 6, industry: 'Fabricated Metal Products' },

  // March 2025
  { month: 'March', year: 2025, category: 'Growth', rank: 1, industry: 'Textile Mills' },
  { month: 'March', year: 2025, category: 'Growth', rank: 2, industry: 'Petroleum & Coal Products' },
  { month: 'March', year: 2025, category: 'Growth', rank: 3, industry: 'Fabricated Metal Products' },
  { month: 'March', year: 2025, category: 'Growth', rank: 4, industry: 'Primary Metals' },
  { month: 'March', year: 2025, category: 'Growth', rank: 5, industry: 'Computer & Electronic Products' },
  { month: 'March', year: 2025, category: 'Growth', rank: 6, industry: 'Nonmetallic Mineral Products' },
  { month: 'March', year: 2025, category: 'Growth', rank: 7, industry: 'Transportation Equipment' },
  { month: 'March', year: 2025, category: 'Growth', rank: 8, industry: 'Electrical Equipment, Appliances & Components' },
  { month: 'March', year: 2025, category: 'Growth', rank: 9, industry: 'Miscellaneous Manufacturing' },
  { month: 'March', year: 2025, category: 'Contraction', rank: 1, industry: 'Wood Products' },
  { month: 'March', year: 2025, category: 'Contraction', rank: 2, industry: 'Paper Products' },
  { month: 'March', year: 2025, category: 'Contraction', rank: 3, industry: 'Plastics & Rubber Products' },
  { month: 'March', year: 2025, category: 'Contraction', rank: 4, industry: 'Furniture & Related Products' },
  { month: 'March', year: 2025, category: 'Contraction', rank: 5, industry: 'Chemical Products' },
  { month: 'March', year: 2025, category: 'Contraction', rank: 6, industry: 'Food, Beverage & Tobacco Products' },
  { month: 'March', year: 2025, category: 'Contraction', rank: 7, industry: 'Machinery' },
];

export const INDUSTRIES = Array.from(new Set(RAW_PMI_DATA.map(d => d.industry))).sort();

export const MONTHS = [
  'March 2025', 'April 2025', 'May 2025', 'June 2025', 'July 2025', 'August 2025',
  'September 2025', 'October 2025', 'November 2025', 'December 2025', 'January 2026', 'February 2026'
];

// Helper to get score for an industry in a given month
// Score = (Growth ? 100 : 0) + (Inverse Rank)
// This is a proxy for the PMI value which isn't provided in the ranking table
export const getIndustryScore = (industry: string, month: string, year: number) => {
  const entry = RAW_PMI_DATA.find(d => d.industry === industry && d.month === month && d.year === year);
  if (!entry) return 50; // Neutral if not found (though all should be found)
  
  // Map rank to a score. 
  // Growth 1 is the highest. Contraction last is the lowest.
  // We'll assume there are roughly 18 industries.
  if (entry.category === 'Growth') {
    return 60 + (18 - entry.rank); // 60 to 77
  } else {
    return 40 - entry.rank; // 39 down to 25
  }
};

// Calculate Z-Score
export const calculateZScore = (values: number[]) => {
  if (values.length === 0) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);
  if (stdDev === 0) return 0;
  return (values[values.length - 1] - mean) / stdDev;
};

export const NAICS_MAPPING: Record<string, string> = {
  "Food, Beverage & Tobacco Products": "311, 312",
  "Textile Mills": "313, 314",
  "Apparel, Leather & Allied Products": "315, 316",
  "Wood Products": "321",
  "Paper Products": "322",
  "Printing & Related Support Activities": "323",
  "Petroleum & Coal Products": "324",
  "Chemical Products": "325",
  "Plastics & Rubber Products": "326",
  "Nonmetallic Mineral Products": "327",
  "Primary Metals": "331",
  "Fabricated Metal Products": "332",
  "Machinery": "333",
  "Computer & Electronic Products": "334",
  "Electrical Equipment, Appliances & Components": "335",
  "Transportation Equipment": "336",
  "Furniture & Related Products": "337",
  "Miscellaneous Manufacturing": "339"
};

export interface Company {
  name: string;
  ticker: string;
  exchange: string;
}

export interface IndustryLookup {
  naics3: string;
  industry: string;
  companies: Company[];
  etfs: string[];
}

export const INDUSTRY_LOOKUP: Record<string, IndustryLookup> = {
  "311": { 
    naics3: "311", 
    industry: "Food Manufacturing", 
    companies: [
      { name: "Hormel", ticker: "HRL", exchange: "NYSE" },
      { name: "Tyson Foods", ticker: "TSN", exchange: "NYSE" },
      { name: "Campbell Soup", ticker: "CPB", exchange: "NYSE" },
      { name: "General Mills", ticker: "GIS", exchange: "NYSE" },
      { name: "B&G Foods", ticker: "BGS", exchange: "NYSE" }
    ], 
    etfs: ["XLP", "PBJ"] 
  },
  "312": { 
    naics3: "312", 
    industry: "Beverage & Tobacco", 
    companies: [
      { name: "Boston Beer", ticker: "SAM", exchange: "NYSE" },
      { name: "Altria", ticker: "MO", exchange: "NYSE" },
      { name: "Vector Group", ticker: "VGR", exchange: "NYSE" },
      { name: "Coca-Cola", ticker: "KO", exchange: "NYSE" },
      { name: "PepsiCo", ticker: "PEP", exchange: "NASDAQ" }
    ], 
    etfs: ["XLP"] 
  },
  "313": { 
    naics3: "313", 
    industry: "Textile Mills", 
    companies: [
      { name: "Unifi", ticker: "UFI", exchange: "NYSE" },
      { name: "Albany International", ticker: "AIN", exchange: "NYSE" },
      { name: "Culp", ticker: "CULP", exchange: "NYSE" },
      { name: "Interface", ticker: "TILE", exchange: "NASDAQ" }
    ], 
    etfs: ["XLI"] 
  },
  "314": { 
    naics3: "314", 
    industry: "Textile Products", 
    companies: [
      { name: "Interface", ticker: "TILE", exchange: "NASDAQ" },
      { name: "Leggett & Platt", ticker: "LEG", exchange: "NYSE" },
      { name: "Tempur Sealy", ticker: "TPX", exchange: "NYSE" }
    ], 
    etfs: ["XLI"] 
  },
  "315": { 
    naics3: "315", 
    industry: "Apparel Manufacturing", 
    companies: [
      { name: "Columbia Sportswear", ticker: "COLM", exchange: "NASDAQ" },
      { name: "GIII Apparel", ticker: "GIII", exchange: "NASDAQ" },
      { name: "Oxford Industries", ticker: "OXM", exchange: "NYSE" },
      { name: "Levi Strauss", ticker: "LEVI", exchange: "NYSE" }
    ], 
    etfs: ["XLY"] 
  },
  "316": { 
    naics3: "316", 
    industry: "Leather Products", 
    companies: [
      { name: "Crocs", ticker: "CROX", exchange: "NASDAQ" },
      { name: "Vera Bradley", ticker: "VRA", exchange: "NASDAQ" },
      { name: "Tapestry", ticker: "TPR", exchange: "NYSE" }
    ], 
    etfs: ["XLY"] 
  },
  "321": { 
    naics3: "321", 
    industry: "Wood Products", 
    companies: [
      { name: "Weyerhaeuser", ticker: "WY", exchange: "NYSE" },
      { name: "Louisiana-Pacific", ticker: "LPX", exchange: "NYSE" },
      { name: "UFP Industries", ticker: "UFPI", exchange: "NASDAQ" }
    ], 
    etfs: ["XHB"] 
  },
  "322": { 
    naics3: "322", 
    industry: "Paper Products", 
    companies: [
      { name: "International Paper", ticker: "IP", exchange: "NYSE" },
      { name: "Packaging Corp", ticker: "PKG", exchange: "NYSE" },
      { name: "WestRock", ticker: "WRK", exchange: "NYSE" }
    ], 
    etfs: ["XLB"] 
  },
  "323": { 
    naics3: "323", 
    industry: "Printing", 
    companies: [
      { name: "Quad Graphics", ticker: "QUAD", exchange: "NYSE" },
      { name: "Deluxe Corp", ticker: "DLX", exchange: "NYSE" }
    ], 
    etfs: ["XLI"] 
  },
  "324": { 
    naics3: "324", 
    industry: "Petroleum & Coal Products", 
    companies: [
      { name: "Valero", ticker: "VLO", exchange: "NYSE" },
      { name: "Marathon Petroleum", ticker: "MPC", exchange: "NYSE" },
      { name: "Phillips 66", ticker: "PSX", exchange: "NYSE" }
    ], 
    etfs: ["XLE"] 
  },
  "325": { 
    naics3: "325", 
    industry: "Chemical Products", 
    companies: [
      { name: "Linde", ticker: "LIN", exchange: "NASDAQ" },
      { name: "Air Products", ticker: "APD", exchange: "NYSE" },
      { name: "Eastman Chemical", ticker: "EMN", exchange: "NYSE" },
      { name: "Olin", ticker: "OLN", exchange: "NYSE" }
    ], 
    etfs: ["XLB"] 
  },
  "326": { 
    naics3: "326", 
    industry: "Plastics & Rubber Products", 
    companies: [
      { name: "Berry Global", ticker: "BERY", exchange: "NYSE" },
      { name: "Avient", ticker: "AVNT", exchange: "NYSE" },
      { name: "AptarGroup", ticker: "ATR", exchange: "NYSE" }
    ], 
    etfs: ["XLB"] 
  },
  "327": { 
    naics3: "327", 
    industry: "Nonmetallic Mineral Products", 
    companies: [
      { name: "Vulcan Materials", ticker: "VMC", exchange: "NYSE" },
      { name: "Martin Marietta", ticker: "MLM", exchange: "NYSE" },
      { name: "Summit Materials", ticker: "SUM", exchange: "NYSE" }
    ], 
    etfs: ["XLB"] 
  },
  "331": { 
    naics3: "331", 
    industry: "Primary Metals", 
    companies: [
      { name: "Nucor", ticker: "NUE", exchange: "NYSE" },
      { name: "Steel Dynamics", ticker: "STLD", exchange: "NASDAQ" },
      { name: "Commercial Metals", ticker: "CMC", exchange: "NYSE" }
    ], 
    etfs: ["SLX", "XME"] 
  },
  "332": { 
    naics3: "332", 
    industry: "Fabricated Metal Products", 
    companies: [
      { name: "Fastenal", ticker: "FAST", exchange: "NASDAQ" },
      { name: "Lincoln Electric", ticker: "LECO", exchange: "NASDAQ" },
      { name: "Worthington Industries", ticker: "WOR", exchange: "NYSE" }
    ], 
    etfs: ["XLI"] 
  },
  "333": { 
    naics3: "333", 
    industry: "Machinery", 
    companies: [
      { name: "Caterpillar", ticker: "CAT", exchange: "NYSE" },
      { name: "Deere", ticker: "DE", exchange: "NYSE" },
      { name: "Illinois Tool Works", ticker: "ITW", exchange: "NYSE" },
      { name: "Parker Hannifin", ticker: "PH", exchange: "NYSE" },
      { name: "Ingersoll Rand", ticker: "IR", exchange: "NYSE" }
    ], 
    etfs: ["XLI", "VIS"] 
  },
  "334": { 
    naics3: "334", 
    industry: "Computer & Electronic Products", 
    companies: [
      { name: "Nvidia", ticker: "NVDA", exchange: "NASDAQ" },
      { name: "Texas Instruments", ticker: "TXN", exchange: "NASDAQ" },
      { name: "Amphenol", ticker: "APH", exchange: "NYSE" },
      { name: "Intel", ticker: "INTC", exchange: "NASDAQ" }
    ], 
    etfs: ["XLK", "SMH"] 
  },
  "335": { 
    naics3: "335", 
    industry: "Electrical Equipment", 
    companies: [
      { name: "Eaton", ticker: "ETN", exchange: "NYSE" },
      { name: "Emerson Electric", ticker: "EMR", exchange: "NYSE" },
      { name: "Hubbell", ticker: "HUBB", exchange: "NYSE" }
    ], 
    etfs: ["XLI"] 
  },
  "336": { 
    naics3: "336", 
    industry: "Transportation Equipment", 
    companies: [
      { name: "Boeing", ticker: "BA", exchange: "NYSE" },
      { name: "Textron", ticker: "TXT", exchange: "NYSE" },
      { name: "Polaris", ticker: "PII", exchange: "NYSE" }
    ], 
    etfs: ["ITA", "XAR"] 
  },
  "337": { 
    naics3: "337", 
    industry: "Furniture", 
    companies: [
      { name: "HNI Corp", ticker: "HNI", exchange: "NYSE" },
      { name: "MillerKnoll", ticker: "MLKN", exchange: "NASDAQ" },
      { name: "La-Z-Boy", ticker: "LZB", exchange: "NYSE" }
    ], 
    etfs: ["XLY"] 
  },
  "339": { 
    naics3: "339", 
    industry: "Miscellaneous Manufacturing", 
    companies: [
      { name: "Ametek", ticker: "AME", exchange: "NYSE" },
      { name: "ESCO Technologies", ticker: "ESE", exchange: "NYSE" },
      { name: "National Presto", ticker: "NPK", exchange: "NYSE" }
    ], 
    etfs: ["XLI"] 
  }
};

export const getSectorMomentum = (industry: string) => {
  const scores = MONTHS.map(m => {
    const [month, year] = m.split(' ');
    return getIndustryScore(industry, month, parseInt(year));
  });

  const naicsString = NAICS_MAPPING[industry] || "";
  const naicsCodes = naicsString.split(',').map(s => s.trim()).filter(Boolean);
  
  const lookupData = naicsCodes.map(code => INDUSTRY_LOOKUP[code]).filter(Boolean);

  const m1 = scores.length >= 2 ? (scores[scores.length - 1] - scores[scores.length - 2]) / 10 : 0;
  const m3 = calculateZScore(scores.slice(-3));
  const m6 = calculateZScore(scores.slice(-6));
  const m12 = calculateZScore(scores);

  return {
    industry,
    naics: naicsString || "N/A",
    lookupData,
    scores,
    m1,
    m3,
    m6,
    m12,
    currentCategory: RAW_PMI_DATA.find(d => d.industry === industry && d.month === 'February' && d.year === 2026)?.category || 'Contraction'
  };
};
