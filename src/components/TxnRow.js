import React from 'react';
import { ListRow } from './index';
import { c, hsl } from '../theme/tokens';

import { money } from '../lib/format';
import { formatDate } from '../lib/date';

/** One transaction, the same everywhere it is listed. `showDate` for lists that
 *  are not already grouped by day. */
export function TxnRow({ txn, currency, showDate = false, last, onPress, menu }) {
  const income = txn.type === 'income';
  const transfer = txn.type === 'transfer';
  const plus = income || (transfer && !txn.out);
  const bits = [showDate ? formatDate(txn.date) : null, txn.cat !== txn.label ? txn.cat : null, !showDate ? txn.time : null];
  return (
    <ListRow
      icon={txn.icon}
      iconColor={txn.color ? hsl(txn.color) : income ? c('income') : c('fgMuted')}
      title={txn.label}
      subtitle={bits.filter(Boolean).join(' · ') || undefined}
      right={`${plus ? '+' : '-'}${money(txn.amount, { currency: txn.currency || currency })}`}
      accent={income ? 'income' : undefined}
      onPress={onPress}
      menu={menu}
      last={last}
    />
  );
}
