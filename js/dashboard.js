import { formatPacificDate, formatPacificTime } from './utils.js';
import { renderPerformanceChart } from './charts.js';

let activityView = 'all';

const activityViewDescriptions = {
  all: 'Sessions and bank transfers, newest first.',
  sessions: 'Poker sessions only, newest first.',
  transactions: 'Deposits and withdrawals only, newest first.',
  weekly: 'Session totals grouped Monday–Sunday in Pacific Time.',
  monthly: 'Session totals grouped by calendar month in Pacific Time.'
};

const defaultActivityHeadings = [
  'Date & Time (PT)', 'Activity Type', 'Duration', 'Hands',
  'Net Profit / Amount', 'Hourly', '$/100 Hands', 'Notes / Description', 'Actions'
];

export function setActivityView(view) {
  if (!Object.hasOwn(activityViewDescriptions, view)) {
    throw new RangeError(`Unknown activity view: ${view}`);
  }

  activityView = view;
  document.querySelectorAll('[data-activity-view]').forEach((button) => {
    const selected = button.dataset.activityView === view;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('bg-indigo-600', selected);
    button.classList.toggle('text-white', selected);
    button.classList.toggle('bg-gray-700', !selected);
    button.classList.toggle('text-gray-300', !selected);
  });
  document.getElementById('activityViewDescription').textContent = activityViewDescriptions[view];
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

export function getFilteredEntries(loggedSessions, bankrollTransactions) {
  const gameFilter = document.getElementById('filterGame')?.value || 'all';
  const stakesFilter = document.getElementById('filterStakes')?.value || 'all';
  const timeframeFilter = document.getElementById('filterTimeframe')?.value || 'all';

  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const filterItem = (item, isSession) => {
    const timestamp = new Date(isSession ? item.startTime : item.timestamp);

    if (timeframeFilter === '30days' && timestamp < thirtyDaysAgo) return false;
    if (timeframeFilter === 'ytd' && timestamp.getFullYear() !== currentYear) return false;
    if (timeframeFilter === 'month' && (timestamp.getFullYear() !== currentYear || timestamp.getMonth() !== currentMonth)) return false;

    if (isSession) {
      if (gameFilter !== 'all' && item.gameType !== gameFilter) return false;
      if (stakesFilter !== 'all' && item.stakes !== stakesFilter) return false;
    }
    return true;
  };

  const filteredSessions = loggedSessions.filter(s => filterItem(s, true));
  const filteredTx = bankrollTransactions.filter(t => filterItem(t, false));

  return { filteredSessions, filteredTx };
}

export function renderDashboardData(loggedSessions, bankrollTransactions) {
  renderUnifiedActivityTable(loggedSessions, bankrollTransactions);
  const { filteredSessions } = getFilteredEntries(loggedSessions, bankrollTransactions);
  renderPerformanceChart(filteredSessions);
}

function renderUnifiedActivityTable(loggedSessions, bankrollTransactions) {
  const tbody = document.getElementById('activityTableBody');
  const mobileContainer = document.getElementById('mobileActivityCards');
  bindActivityActions(tbody);
  bindActivityActions(mobileContainer);

  const { filteredSessions, filteredTx } = getFilteredEntries(loggedSessions, bankrollTransactions);

  const combined = [
    ...filteredSessions.map(s => ({ ...s, entryType: 'session', sortTime: new Date(s.startTime).getTime() })),
    ...filteredTx.map(t => ({ ...t, entryType: 'transaction', sortTime: new Date(t.timestamp).getTime() }))
  ].sort((a, b) => b.sortTime - a.sortTime);

  const visibleEntries = activityView === 'sessions'
    ? combined.filter(item => item.entryType === 'session')
    : activityView === 'transactions'
      ? combined.filter(item => item.entryType === 'transaction')
      : combined;
  const isPeriodView = activityView === 'weekly' || activityView === 'monthly';
  const headingLabels = isPeriodView
    ? [
        activityView === 'weekly' ? 'Week (Mon–Sun, PT)' : 'Month (PT)',
        'Sessions', 'Hours Played', 'Hands Played', 'Net Session Profit',
        'Hourly Rate', '$/100 Hands', 'Win Rate', ''
      ]
    : defaultActivityHeadings;
  document.querySelectorAll('#activityTableHead th').forEach((heading, index) => {
    heading.textContent = headingLabels[index];
  });

  calculateOverallStats(filteredSessions, loggedSessions, bankrollTransactions);

  if (isPeriodView) {
    renderPeriodSummaries(filteredSessions, activityView);
    return;
  }

  const countLabel = activityView === 'sessions'
    ? `${visibleEntries.length} sessions shown`
    : activityView === 'transactions'
      ? `${visibleEntries.length} transactions shown`
      : `${visibleEntries.length} entries shown`;
  document.getElementById('activityCount').textContent = countLabel;

  if (visibleEntries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-gray-500">No recorded sessions or transactions match the selected filters.</td></tr>`;
    mobileContainer.innerHTML = `<div class="p-6 text-center text-gray-500 text-sm">No recorded sessions or transactions match the selected filters.</div>`;
    return;
  }

  // 1. GENERATE DESKTOP TABLE ROWS
  tbody.innerHTML = visibleEntries.map(item => {
    if (item.entryType === 'session') {
      const start = new Date(item.startTime);
      const end = new Date(item.endTime);
      const durationHrs = Math.max(0.1, (end - start) / 3600000);
      const totalHands = (item.endHand && item.startHand) ? (item.endHand - item.startHand) : 0;
      const profit = item.netProfit || 0;
      const hourly = profit / durationHrs;
      const per100 = totalHands > 0 ? (profit / totalHands) * 100 : 0;
      const gameIcon = item.gameType && item.gameType.toLowerCase().includes('plo') ? '♣️' : '♠️';

      return `
        <tr class="bg-gray-850 hover:bg-gray-750 transition shadow-sm border border-gray-700/60 rounded-xl">
          <td class="py-3 px-3 rounded-l-xl">
            <div class="font-medium text-gray-200">${formatPacificDate(item.startTime)}</div>
            <div class="text-xs text-gray-400">${formatPacificTime(item.startTime)}</div>
          </td>
          <td class="py-3 px-3 font-semibold text-gray-200">${gameIcon} ${escapeHtml(item.gameType)} <span class="text-xs text-gray-400">(${escapeHtml(item.stakes)})</span></td>
          <td class="py-3 px-3">${durationHrs.toFixed(1)} hrs</td>
          <td class="py-3 px-3">
            <div>${totalHands > 0 ? totalHands.toLocaleString() + ' hands' : '--'}</div>
            <div class="text-xs text-gray-400">${item.startHand || 0} - ${item.endHand || 0}</div>
          </td>
          <td class="py-3 px-3 font-bold ${profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
            <div>${profit >= 0 ? '+' : ''}$${profit.toFixed(2)}</div>
            <div class="text-xs text-gray-400 font-normal">$${(item.cashOut || 0).toFixed(2)} - $${(item.buyIn || 0).toFixed(2)}</div>
          </td>
          <td class="py-3 px-3 ${hourly >= 0 ? 'text-emerald-400' : 'text-rose-400'}">$${hourly.toFixed(2)}/hr</td>
          <td class="py-3 px-3 ${per100 >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${totalHands > 0 ? (per100 >= 0 ? '+' : '') + '$' + per100.toFixed(2) : '--'}</td>
          <td class="py-3 px-3 max-w-xs truncate text-xs text-gray-400" title="${escapeHtml(item.notes)}">${escapeHtml(item.notes || '--')}</td>
          <td class="py-3 px-3 text-right space-x-2 rounded-r-xl">
            <button data-action="edit-session" data-id="${escapeHtml(item.id)}" class="text-indigo-400 hover:text-indigo-300 font-medium text-xs">Edit</button>
            <button data-action="delete-session" data-id="${escapeHtml(item.id)}" class="text-rose-400 hover:text-rose-300 font-medium text-xs">Delete</button>
          </td>
        </tr>
      `;
    } else {
      const isWithdrawal = item.type === 'withdrawal';
      const transactionColor = isWithdrawal ? 'text-emerald-400' : 'text-yellow-400';
      const transactionAmount = Number(item.amount) || 0;
      return `
        <tr class="bg-gray-850/60 hover:bg-gray-750 transition shadow-sm border border-gray-700/40 rounded-xl">
          <td class="py-3 px-3 rounded-l-xl">
            <div class="font-medium text-gray-200">${formatPacificDate(item.timestamp)}</div>
            <div class="text-xs text-gray-400">${formatPacificTime(item.timestamp)}</div>
          </td>
          <td class="py-3 px-3 font-semibold capitalize ${transactionColor}">💳 Bankroll ${escapeHtml(item.type)}</td>
          <td class="py-3 px-3 text-gray-500">--</td>
          <td class="py-3 px-3 text-gray-500">--</td>
          <td class="py-3 px-3 font-bold ${transactionColor}">${isWithdrawal ? '-' : '+'}$${Math.abs(transactionAmount).toFixed(2)}</td>
          <td class="py-3 px-3 text-gray-500">--</td>
          <td class="py-3 px-3 text-gray-500">--</td>
          <td class="py-3 px-3 text-xs text-gray-300">
            <div>${escapeHtml(item.note || '--')}</div>
            ${item.excludeFromCalculations ? '<span class="mt-1 inline-block rounded bg-gray-700 px-1.5 py-0.5 text-[10px] text-gray-300">Excluded from calculations</span>' : ''}
          </td>
          <td class="py-3 px-3 text-right space-x-2 rounded-r-xl">
            <button data-action="edit-transaction" data-id="${escapeHtml(item.id)}" class="text-indigo-400 text-xs">Edit</button>
            <button data-action="delete-transaction" data-id="${escapeHtml(item.id)}" class="text-rose-400 text-xs">Delete</button>
          </td>
        </tr>
      `;
    }
  }).join('');

  // 2. GENERATE MOBILE CARDS (This part was missing!)
  mobileContainer.innerHTML = visibleEntries.map(item => {
    if (item.entryType === 'session') {
      const start = new Date(item.startTime);
      const end = new Date(item.endTime);
      const durationHrs = Math.max(0.1, (end - start) / 3600000);
      const totalHands = (item.endHand && item.startHand) ? (item.endHand - item.startHand) : 0;
      const profit = item.netProfit || 0;
      const hourly = profit / durationHrs;
      const per100 = totalHands > 0 ? (profit / totalHands) * 100 : 0;
      const gameIcon = item.gameType && item.gameType.toLowerCase().includes('plo') ? '♣️' : '♠️';

      return `
        <div class="p-4 space-y-3 bg-gray-850 rounded-xl border border-gray-700/80 shadow-md">
          <div class="flex justify-between items-start">
            <div>
              <div class="font-bold text-gray-100 flex items-center space-x-1.5">
                <span>${gameIcon}</span>
                <span>${escapeHtml(item.gameType)}</span>
                <span class="text-xs text-gray-400 font-normal">(${escapeHtml(item.stakes)})</span>
              </div>
              <div class="text-xs text-gray-400 mt-0.5">
                ${formatPacificDate(item.startTime)} • ${formatPacificTime(item.startTime)}
              </div>
            </div>
            <div class="text-right">
              <div class="text-lg font-extrabold ${profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
                ${profit >= 0 ? '+' : ''}$${profit.toFixed(2)}
              </div>
              <div class="text-[11px] text-gray-400">
                $${(item.cashOut || 0).toFixed(2)} - $${(item.buyIn || 0).toFixed(2)}
              </div>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2 bg-gray-900/60 p-2.5 rounded-lg border border-gray-700/50 text-xs">
            <div>
              <div class="text-gray-400 text-[10px]">DURATION</div>
              <div class="font-semibold text-gray-200">${durationHrs.toFixed(1)} hrs</div>
            </div>
            <div>
              <div class="text-gray-400 text-[10px]">HOURLY</div>
              <div class="font-semibold ${hourly >= 0 ? 'text-emerald-400' : 'text-rose-400'}">$${hourly.toFixed(2)}/hr</div>
            </div>
            <div>
              <div class="text-gray-400 text-[10px]">$/100 HANDS</div>
              <div class="font-semibold ${per100 >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${totalHands > 0 ? (per100 >= 0 ? '+' : '') + '$' + per100.toFixed(2) : '--'}</div>
            </div>
          </div>

          <div class="flex justify-between items-center text-xs text-gray-300">
            <div>
              <span class="text-gray-400">Hands:</span> 
              <span class="font-medium text-gray-200">${totalHands > 0 ? totalHands.toLocaleString() : '--'}</span>
              <span class="text-[10px] text-gray-400">(${item.startHand || 0}-${item.endHand || 0})</span>
            </div>
          </div>
          ${item.notes ? `<div class="text-xs text-gray-400 italic bg-gray-900/40 p-2 rounded border border-gray-800">"${escapeHtml(item.notes)}"</div>` : ''}

          <div class="flex justify-end space-x-3 pt-2 border-t border-gray-700/40">
            <button data-action="edit-session" data-id="${escapeHtml(item.id)}" class="text-indigo-400 hover:text-indigo-300 font-medium text-xs px-2.5 py-1 bg-indigo-950/40 rounded border border-indigo-900/50">Edit</button>
            <button data-action="delete-session" data-id="${escapeHtml(item.id)}" class="text-rose-400 hover:text-rose-300 font-medium text-xs px-2.5 py-1 bg-rose-950/40 rounded border border-rose-900/50">Delete</button>
          </div>
        </div>
      `;
    } else {
      const isWithdrawal = item.type === 'withdrawal';
      const transactionColor = isWithdrawal ? 'text-emerald-400' : 'text-yellow-400';
      const transactionAmount = Number(item.amount) || 0;
      return `
        <div class="p-4 space-y-2 bg-gray-850/70 rounded-xl border border-gray-700/60 shadow-md">
          <div class="flex justify-between items-start">
            <div class="font-semibold capitalize ${transactionColor} flex items-center space-x-1.5">
              <span>💳</span>
              <span>Bankroll ${escapeHtml(item.type)}</span>
            </div>
            <div class="text-base font-bold ${transactionColor}">
              ${isWithdrawal ? '-' : '+'}$${Math.abs(transactionAmount).toFixed(2)}
            </div>
          </div>
          <div class="text-xs text-gray-400">
            ${formatPacificDate(item.timestamp)} • ${formatPacificTime(item.timestamp)}
          </div>
          ${item.excludeFromCalculations ? '<div><span class="inline-block rounded bg-gray-700 px-1.5 py-0.5 text-[10px] text-gray-300">Excluded from calculations</span></div>' : ''}
          ${item.note ? `<div class="text-xs text-gray-300 italic">${escapeHtml(item.note)}</div>` : ''}
          <div class="flex justify-end space-x-3 pt-1 border-t border-gray-700/40">
            <button data-action="edit-transaction" data-id="${escapeHtml(item.id)}" class="text-indigo-400 text-xs">Edit</button>
            <button data-action="delete-transaction" data-id="${escapeHtml(item.id)}" class="text-rose-400 text-xs">Delete</button>
          </div>
        </div>
      `;
    }
  }).join('');
}

function bindActivityActions(container) {
  if (container.dataset.actionsBound) return;
  container.dataset.actionsBound = 'true';
  container.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) return;

    const handlers = {
      'edit-session': window.editSession,
      'delete-session': window.deleteSession,
      'edit-transaction': window.editTransaction,
      'delete-transaction': window.deleteTransaction
    };
    handlers[button.dataset.action]?.(button.dataset.id);
  });
}

function getPacificDateParts(value) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(value));
  return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
}

function getPeriodKey(session, period) {
  const { year, month, day } = getPacificDateParts(session.startTime);
  if (period === 'monthly') return `${year}-${String(month).padStart(2, '0')}-01`;

  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const monday = new Date(Date.UTC(year, month - 1, day - ((weekday + 6) % 7)));
  return monday.toISOString().slice(0, 10);
}

function getPeriodLabel(periodStart, period) {
  const [year, month, day] = periodStart.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (period === 'monthly') {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(date);
  }
  return `Week of ${new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date)}`;
}

function getPeriodSummaries(sessions, period) {
  const summaries = new Map();
  sessions.forEach(session => {
    const periodStart = getPeriodKey(session, period);
    if (!summaries.has(periodStart)) {
      summaries.set(periodStart, {
        periodStart,
        sessions: 0,
        profit: 0,
        hours: 0,
        hands: 0,
        wins: 0
      });
    }

    const summary = summaries.get(periodStart);
    const profit = Number(session.netProfit) || 0;
    const start = new Date(session.startTime);
    const end = new Date(session.endTime);
    summary.sessions++;
    summary.profit += profit;
    summary.hours += Math.max(0, (end - start) / 3600000);
    summary.hands += session.endHand && session.startHand ? session.endHand - session.startHand : 0;
    if (profit > 0) summary.wins++;
  });

  return [...summaries.values()].sort((a, b) => b.periodStart.localeCompare(a.periodStart));
}

function renderPeriodSummaries(filteredSessions, period) {
  const tbody = document.getElementById('activityTableBody');
  const mobileContainer = document.getElementById('mobileActivityCards');
  const summaries = getPeriodSummaries(filteredSessions, period);
  const unit = period === 'weekly' ? 'weeks' : 'months';

  document.getElementById('activityCount').textContent = `${summaries.length} ${unit} shown`;
  if (summaries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-gray-500">No recorded sessions match the selected filters.</td></tr>`;
    mobileContainer.innerHTML = `<div class="p-6 text-center text-gray-500 text-sm">No recorded sessions match the selected filters.</div>`;
    return;
  }

  tbody.innerHTML = summaries.map(summary => {
    const hourly = summary.hours > 0 ? summary.profit / summary.hours : 0;
    const per100 = summary.hands > 0 ? (summary.profit / summary.hands) * 100 : 0;
    const winRate = Math.round((summary.wins / summary.sessions) * 100);
    return `
      <tr class="bg-gray-850 hover:bg-gray-750 transition shadow-sm border border-gray-700/60 rounded-xl">
        <td class="py-3 px-3 rounded-l-xl font-medium text-gray-200">${getPeriodLabel(summary.periodStart, period)}</td>
        <td class="py-3 px-3">${summary.sessions}</td>
        <td class="py-3 px-3">${summary.hours.toFixed(1)} hrs</td>
        <td class="py-3 px-3">${summary.hands.toLocaleString()}</td>
        <td class="py-3 px-3 font-bold ${summary.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${summary.profit < 0 ? '-' : summary.profit > 0 ? '+' : ''}$${Math.abs(summary.profit).toFixed(2)}</td>
        <td class="py-3 px-3 ${hourly >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${summary.hours > 0 ? `$${hourly.toFixed(2)}/hr` : '--'}</td>
        <td class="py-3 px-3 ${per100 >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${summary.hands > 0 ? `${per100 >= 0 ? '+' : ''}$${per100.toFixed(2)}` : '--'}</td>
        <td class="py-3 px-3">${winRate}%</td>
        <td class="py-3 px-3 rounded-r-xl"></td>
      </tr>
    `;
  }).join('');

  mobileContainer.innerHTML = summaries.map(summary => {
    const hourly = summary.hours > 0 ? summary.profit / summary.hours : 0;
    const winRate = Math.round((summary.wins / summary.sessions) * 100);
    return `
      <div class="p-4 space-y-3 bg-gray-850 rounded-xl border border-gray-700/80 shadow-md">
        <div class="flex justify-between items-start gap-3">
          <div>
            <div class="font-bold text-gray-100">${getPeriodLabel(summary.periodStart, period)}</div>
            <div class="text-xs text-gray-400">${summary.sessions} sessions · ${summary.hours.toFixed(1)} hrs</div>
          </div>
          <div class="text-right font-extrabold ${summary.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${summary.profit < 0 ? '-' : summary.profit > 0 ? '+' : ''}$${Math.abs(summary.profit).toFixed(2)}</div>
        </div>
        <div class="grid grid-cols-3 gap-2 bg-gray-900/60 p-2.5 rounded-lg border border-gray-700/50 text-xs">
          <div><div class="text-gray-400 text-[10px]">HANDS</div><div class="font-semibold">${summary.hands.toLocaleString()}</div></div>
          <div><div class="text-gray-400 text-[10px]">HOURLY</div><div class="font-semibold">${summary.hours > 0 ? `$${hourly.toFixed(2)}/hr` : '--'}</div></div>
          <div><div class="text-gray-400 text-[10px]">WIN RATE</div><div class="font-semibold">${winRate}%</div></div>
        </div>
      </div>
    `;
  }).join('');
}

function calculateOverallStats(filteredSessions, loggedSessions, bankrollTransactions) {
  let totalSessionProfit = 0;
  let totalHours = 0;
  let totalHands = 0;
  let winningSessionsCount = 0;

  filteredSessions.forEach(s => {
    const profit = s.netProfit || 0;
    totalSessionProfit += profit;
    if (profit > 0) winningSessionsCount++;

    const start = new Date(s.startTime);
    const end = new Date(s.endTime);
    totalHours += Math.max(0, (end - start) / 3600000);

    if (s.endHand && s.startHand) totalHands += (s.endHand - s.startHand);
  });

  const winRatePct = filteredSessions.length > 0 ? Math.round((winningSessionsCount / filteredSessions.length) * 100) : 0;

  let sortedSessions = [...loggedSessions].sort((a, b) => {
    const timeA = new Date(a.endTime || a.startTime || a.date || 0).getTime();
    const timeB = new Date(b.endTime || b.startTime || b.date || 0).getTime();
    return timeB - timeA;
  });
  
  let latestSession = sortedSessions[0];
  let latestEndingBankroll = latestSession
    ? Number(latestSession.cashOut ?? latestSession.endingBankroll ?? 0)
    : 0;
  let latestSessionTime = latestSession
    ? new Date(latestSession.endTime || latestSession.startTime || latestSession.date || 0).getTime()
    : 0;
  
  const includedTransactions = bankrollTransactions.filter(transaction => !transaction.excludeFromCalculations);
  let postSessionTxAdjustments = includedTransactions
    .filter((t) => new Date(t.date || t.timestamp || t.createdAt || 0).getTime() > latestSessionTime)
    .reduce((acc, t) => acc + (t.amount || 0), 0);
  
  let grandTotalBankroll = latestEndingBankroll + postSessionTxAdjustments;

  document.getElementById('statBankroll').textContent = `$${grandTotalBankroll.toFixed(2)}`;
  document.getElementById('statNetProfit').textContent = `${totalSessionProfit >= 0 ? '+' : ''}$${totalSessionProfit.toFixed(2)}`;
  document.getElementById('statNetProfit').className = `text-xl md:text-2xl font-bold ${totalSessionProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`;
  document.getElementById('statHours').textContent = `${totalHours.toFixed(1)} hrs`;
  document.getElementById('statHands').innerHTML = `${totalHands.toLocaleString()} <span class="text-xs font-normal text-gray-400">(${winRatePct}% win)</span>`;

  const overallHourly = totalHours > 0 ? (totalSessionProfit / totalHours) : 0;
  document.getElementById('statHourly').textContent = `$${overallHourly.toFixed(2)}/hr`;
  document.getElementById('statHourly').className = `text-xl md:text-2xl font-bold ${overallHourly >= 0 ? 'text-emerald-400' : 'text-rose-400'}`;

  const transferTotals = includedTransactions.reduce((totals, transaction) => {
    const amount = Number(transaction.amount) || 0;
    if (amount > 0) totals.deposits += amount;
    if (amount < 0) totals.withdrawals += Math.abs(amount);
    totals.net += -amount;
    return totals;
  }, { deposits: 0, withdrawals: 0, net: 0 });
  const transferNetElement = document.getElementById('statBankTransfersNet');
  transferNetElement.textContent = `${transferTotals.net < 0 ? '-' : transferTotals.net > 0 ? '+' : ''}$${Math.abs(transferTotals.net).toFixed(2)}`;
  transferNetElement.className = `text-xl md:text-2xl font-bold ${transferTotals.net > 0 ? 'text-emerald-400' : transferTotals.net < 0 ? 'text-yellow-400' : 'text-gray-100'}`;
  document.getElementById('statBankTransfersDeposits').textContent = `$${transferTotals.deposits.toFixed(2)}`;
  document.getElementById('statBankTransfersWithdrawals').textContent = `$${transferTotals.withdrawals.toFixed(2)}`;
}

export function exportToCSV(loggedSessions, bankrollTransactions = []) {
  if (loggedSessions.length === 0 && bankrollTransactions.length === 0) {
    alert("No session or transaction data available to export.");
    return;
  }

  const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const safeText = (value) => {
    const text = String(value ?? '');
    return /^[\t\r\n ]*[=+@-]/.test(text) ? `'${text}` : text;
  };
  const header = [
    'Date (PT)', 'Record Type', 'Game', 'Stakes', 'Start Time (PT)', 'End Time (PT)',
    'Hours', 'Start Hand', 'End Hand', 'Total Hands', 'Buy In', 'Cash Out',
    'Net Profit / Amount', '$/100 Hands', 'Transaction Type', 'Notes', 'Calculation Status'
  ];
  const rows = loggedSessions.map(session => {
    const start = new Date(session.startTime);
    const end = new Date(session.endTime);
    const hours = ((end - start) / 3600000).toFixed(2);
    const hands = (session.endHand && session.startHand) ? session.endHand - session.startHand : 0;
    const profit = session.netProfit || 0;
    const per100 = hands > 0 ? (profit / hands) * 100 : 0;

    return {
      timestamp: start.getTime(),
      values: [
        formatPacificDate(session.startTime), 'Session', safeText(session.gameType), safeText(session.stakes),
        formatPacificTime(session.startTime), formatPacificTime(session.endTime), hours,
        session.startHand ?? '', session.endHand ?? '', hands, session.buyIn ?? '', session.cashOut ?? '',
        profit, per100.toFixed(2), '', safeText(session.notes), ''
      ]
    };
  });

  bankrollTransactions.forEach(transaction => {
    const timestamp = new Date(transaction.timestamp);
    rows.push({
      timestamp: timestamp.getTime(),
      values: [
        formatPacificDate(transaction.timestamp), 'Transaction', '', '',
        formatPacificTime(transaction.timestamp), '', '', '', '', '', '', '',
        transaction.amount ?? 0, '', safeText(transaction.type), safeText(transaction.note),
        transaction.excludeFromCalculations ? 'Excluded' : 'Included'
      ]
    });
  });

  const csv = [header, ...rows.sort((a, b) => b.timestamp - a.timestamp).map(row => row.values)]
    .map(row => row.map(csvCell).join(','))
    .join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `poker_bankroll_export_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
