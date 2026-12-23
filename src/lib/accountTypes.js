const LABELS = {
  cash: 'Cash', bank: 'Bank account', checking: 'Bank account', savings: 'Savings',
  credit: 'Credit card', investment: 'Investments', emergency: 'Emergency fund',
};

/** An account type in words; the database stores "bank", "credit"... */
export const typeLabel = (type) => LABELS[String(type || '').toLowerCase()] || 'Account';
